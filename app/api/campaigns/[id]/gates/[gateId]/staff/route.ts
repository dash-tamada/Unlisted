import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor, ROLES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

// Assigns a staff member to a gate directly from that event's Gates tab —
// either an EXISTING account (any role; only GATE_STAFF is actually
// restricted to assigned gates at check-in, but any staff can be scoped
// here for the record) or a brand-new Gate Staff account created inline so
// an admin never has to leave this screen to reach the Users page. Same
// authorization as the Gates route itself (MANAGE_GATES) — assigning who
// can scan at a gate is treated as part of managing the gate.

async function authorize(req: NextRequest, campaignId: string) {
  const actor = await resolveActor(req);
  if (!actor) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_GATES)) {
      return { error: NextResponse.json({ error: "You don't have permission to manage gates." }, { status: 403 }) } as const;
    }
    if (!(await requireOrganizationAccess(actor, campaignId))) {
      return { error: NextResponse.json({ error: "You don't have access to that event." }, { status: 403 }) } as const;
    }
  }
  return { actor } as const;
}

export async function POST(req: NextRequest, { params }: { params: { id: string; gateId: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gate = await prisma.gate.findUnique({ where: { id: params.gateId } });
  if (!gate || gate.campaignId !== params.id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  let staffId: string;
  let staffSummary: { id: string; name: string; mobile: string };

  if (typeof body.staffId === "string" && body.staffId) {
    // Assigning an already-existing account (created earlier here or on the
    // Users page) — just adds this gate to whatever gates it already has.
    const existing = await prisma.staffUser.findUnique({ where: { id: body.staffId } });
    if (!existing) return NextResponse.json({ error: "Staff member not found." }, { status: 404 });
    if (auth.actor.kind === "staff" && existing.organizationId !== auth.actor.staffUser.organizationId) {
      return NextResponse.json({ error: "That account isn't part of your team." }, { status: 403 });
    }
    staffId = existing.id;
    staffSummary = { id: existing.id, name: existing.name, mobile: existing.mobile };
  } else {
    // Creating a brand-new Gate Staff account, pre-assigned to this one
    // gate — the same account the Users page's "Gate Staff" role creates.
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const mobileDigits = typeof body.mobile === "string" ? body.mobile.replace(/\D/g, "").slice(-10) : "";
    if (name.length < 2) return NextResponse.json({ error: "Enter a name." }, { status: 400 });
    if (!/^\d{10}$/.test(mobileDigits)) return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
    const mobile = `+91${mobileDigits}`;

    const conflict = await prisma.staffUser.findUnique({ where: { mobile } });
    if (conflict) {
      return NextResponse.json(
        { error: "A user with this mobile number already exists — assign them from the existing staff list instead." },
        { status: 409 }
      );
    }

    const organizationId = auth.actor.kind === "staff" ? auth.actor.staffUser.organizationId : null;
    const created = await prisma.staffUser.create({
      data: { name, mobile, role: ROLES.GATE_STAFF, organizationId },
    });
    staffId = created.id;
    staffSummary = { id: created.id, name: created.name, mobile: created.mobile };

    await writeAuditLog({
      actor: auth.actor,
      action: "STAFF_CREATED",
      entityType: "StaffUser",
      entityId: created.id,
      campaignId: params.id,
      after: { name: created.name, mobile: created.mobile, role: created.role, gateIds: [params.gateId] },
    });
  }

  await prisma.staffGateAssignment.upsert({
    where: { staffId_gateId: { staffId, gateId: params.gateId } },
    update: {},
    create: { staffId, gateId: params.gateId },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "GATE_UPDATED",
    entityType: "Gate",
    entityId: gate.id,
    campaignId: params.id,
    after: { staffAssigned: staffSummary.name },
  });

  return NextResponse.json({ staff: staffSummary }, { status: 201 });
}
