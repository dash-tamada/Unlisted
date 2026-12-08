import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

// Gates are entry points for a campaign ("Gate A", "VIP Gate") — ticket
// types are linked to which gate(s) their holders may use (TicketTypeGate,
// added in a later phase), and Gate Staff are restricted to scanning at
// specific gates (StaffGateAssignment). Accessible to platform Admins and
// to the owning Event Partner organization's staff with MANAGE_GATES.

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

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gates = await prisma.gate.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
    include: {
      // The "tickets" count is filtered to actually CHECKED_IN tickets —
      // this is what the Gates tab's "Tickets scanned" column shows, and an
      // unfiltered count would include every VALID ticket merely assigned
      // to this gate (issued but never scanned), which is a different
      // number and was showing here as a false "already scanned" count.
      _count: { select: { staffAssignments: true, tickets: { where: { status: "CHECKED_IN" } } } },
      // Embedded here (not a separate fetch) so the Gates tab can list and
      // manage each gate's staff inline without another round trip.
      staffAssignments: { include: { staff: { select: { id: true, name: true, mobile: true } } } },
      // Ticket types mapped to this gate — so the Gates tab can show and edit
      // which tickets are valid here (the per-gate side of TicketTypeGate).
      ticketTypes: { include: { ticketType: { select: { id: true, name: true } } } },
    },
  });

  return NextResponse.json({
    gates: gates.map((g) => ({
      id: g.id,
      name: g.name,
      code: g.code,
      description: g.description,
      active: g.active,
      staffCount: g._count.staffAssignments,
      ticketCount: g._count.tickets,
      staff: g.staffAssignments.map((sa) => ({ id: sa.staff.id, name: sa.staff.name, mobile: sa.staff.mobile })),
      ticketTypes: g.ticketTypes.map((tt) => ({ id: tt.ticketType.id, name: tt.ticketType.name })),
      createdAt: g.createdAt,
    })),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_") : "";
  const description = typeof body.description === "string" ? body.description.trim() || null : null;
  if (name.length < 1) return NextResponse.json({ error: "Gate name is required." }, { status: 400 });
  if (code.length < 1) return NextResponse.json({ error: "Gate code is required." }, { status: 400 });

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  const existing = await prisma.gate.findUnique({ where: { campaignId_code: { campaignId: params.id, code } } });
  if (existing) return NextResponse.json({ error: "A gate with this code already exists on this event." }, { status: 409 });

  const gate = await prisma.gate.create({ data: { campaignId: params.id, name, code, description } });

  await writeAuditLog({
    actor: auth.actor,
    action: "GATE_CREATED",
    entityType: "Gate",
    entityId: gate.id,
    campaignId: params.id,
    after: { name: gate.name, code: gate.code },
  });

  return NextResponse.json({ gate }, { status: 201 });
}
