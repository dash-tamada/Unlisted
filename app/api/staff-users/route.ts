import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffCreateSchema } from "@/lib/validators";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor, ROLES, type Role } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

// Staff directory. Two callers can hit this now:
//  1. A platform Admin (requireAdminSession) — sees/creates every account,
//     platform-wide, same as before this feature existed.
//  2. An Event Partner / Partner Admin (org-scoped StaffUser with the
//     MANAGE_TEAM capability) — sees/creates only accounts within their OWN
//     organization (spec section 9: "must NOT see or modify other Event
//     Partners' events/data"). organizationId is always taken from the
//     actor's own session, never from the request body, so a team member
//     can't be created into a different organization by tampering with the
//     payload.

export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_TEAM)) {
    return NextResponse.json({ error: "You don't have permission to view team members." }, { status: 403 });
  }

  const where = actor.kind === "staff" ? { organizationId: actor.staffUser.organizationId } : {};

  const staff = await prisma.staffUser.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { assignments: true } }, gateAssignments: { include: { gate: { select: { id: true, name: true, campaignId: true } } } } },
  });

  return NextResponse.json({
    staff: staff.map((s) => ({
      id: s.id,
      name: s.name,
      mobile: s.mobile,
      role: s.role,
      organizationId: s.organizationId,
      permissions: Array.isArray(s.permissions) ? s.permissions : [],
      assignmentCount: s._count.assignments,
      gates: s.gateAssignments.map((ga) => ({ id: ga.gate.id, name: ga.gate.name, campaignId: ga.gate.campaignId })),
      createdAt: s.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_TEAM)) {
    return NextResponse.json({ error: "You don't have permission to add team members." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = staffCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const role: Role = parsed.data.role === "PARTNER" ? ROLES.EVENT_PARTNER : (parsed.data.role as Role);

  // An org actor may only add team members into their own organization, and
  // may never create another EVENT_PARTNER (org "owner") or a platform
  // ADMIN/SUPER_ADMIN account — those stay platform-Admin-only actions.
  let organizationId: string | null = null;
  if (actor.kind === "staff") {
    organizationId = actor.staffUser.organizationId;
    if (!organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    if (role === ROLES.EVENT_PARTNER || role === ROLES.ADMIN || role === ROLES.SUPER_ADMIN) {
      return NextResponse.json({ error: "You can't create that role." }, { status: 403 });
    }
  } else if (role === ROLES.PARTNER_ADMIN) {
    // A platform Admin has no existing organization to attach a Partner
    // Admin to from this page (no org picker exists yet) — a Partner Admin
    // should be added by that organization's own Event Partner instead.
    return NextResponse.json({ error: "Partner Admins are added by their Event Partner's own team page, not here." }, { status: 400 });
  }

  const mobile = `+91${parsed.data.mobile}`;
  const existing = await prisma.staffUser.findUnique({ where: { mobile } });
  if (existing) {
    return NextResponse.json({ error: "A user with this mobile number already exists." }, { status: 409 });
  }

  if (role === ROLES.GATE_STAFF) {
    if (!parsed.data.campaignId || !parsed.data.gateIds || parsed.data.gateIds.length === 0) {
      return NextResponse.json({ error: "Gate Staff need at least one assigned gate." }, { status: 400 });
    }
    if (actor.kind === "staff" && !(await requireOrganizationAccess(actor, parsed.data.campaignId))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
    const gates = await prisma.gate.findMany({ where: { id: { in: parsed.data.gateIds }, campaignId: parsed.data.campaignId } });
    if (gates.length !== parsed.data.gateIds.length) {
      return NextResponse.json({ error: "One or more gates weren't found on that event." }, { status: 400 });
    }
  }

  // A platform Admin creating a brand-new EVENT_PARTNER is founding a new
  // organization — create it here rather than requiring a separate step,
  // since there's nowhere else in this phase's UI to do it first. Renaming
  // the organization later is a follow-up UI item, not needed to unblock
  // this account from working.
  if (role === ROLES.EVENT_PARTNER && actor.kind === "platform-admin") {
    const organization = await prisma.organization.create({ data: { name: `${parsed.data.name}'s Organization` } });
    organizationId = organization.id;
  }

  const staff = await prisma.staffUser.create({
    data: {
      name: parsed.data.name,
      mobile,
      role,
      organizationId,
      permissions: role === ROLES.STAFF ? parsed.data.permissions ?? [] : undefined,
    },
  });

  if (role === ROLES.GATE_STAFF && parsed.data.gateIds) {
    await prisma.staffGateAssignment.createMany({
      data: parsed.data.gateIds.map((gateId) => ({ staffId: staff.id, gateId })),
      skipDuplicates: true,
    });
  }

  await writeAuditLog({
    actor,
    action: "STAFF_CREATED",
    entityType: "StaffUser",
    entityId: staff.id,
    campaignId: parsed.data.campaignId ?? null,
    after: { name: staff.name, mobile: staff.mobile, role: staff.role, permissions: parsed.data.permissions ?? null, gateIds: parsed.data.gateIds ?? null },
  });

  return NextResponse.json({ staff: { id: staff.id, name: staff.name, mobile: staff.mobile, role: staff.role } }, { status: 201 });
}
