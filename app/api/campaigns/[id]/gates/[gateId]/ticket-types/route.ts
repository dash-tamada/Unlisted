import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

// The per-gate side of the TicketTypeGate mapping: which ticket types' holders
// may enter through this gate. The Tickets tab edits the same links from the
// ticket-type side; this route lets an admin map tickets directly from the
// Gates tab. Same authorization as managing the gate (MANAGE_GATES).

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

/** Replaces this gate's ticket-type mapping with the given set. */
export async function PUT(req: NextRequest, { params }: { params: { id: string; gateId: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gate = await prisma.gate.findUnique({ where: { id: params.gateId } });
  if (!gate || gate.campaignId !== params.id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const requested = Array.isArray(body.ticketTypeIds)
    ? body.ticketTypeIds.filter((x: unknown): x is string => typeof x === "string")
    : [];

  // Only ticket types belonging to THIS event are accepted — a client can't
  // wire a gate to another event's ticket type.
  const valid = await prisma.ticketType.findMany({
    where: { id: { in: requested }, campaignId: params.id },
    select: { id: true },
  });
  const validIds = valid.map((v) => v.id);

  await prisma.$transaction([
    prisma.ticketTypeGate.deleteMany({ where: { gateId: params.gateId } }),
    ...(validIds.length
      ? [prisma.ticketTypeGate.createMany({ data: validIds.map((id) => ({ gateId: params.gateId, ticketTypeId: id })) })]
      : []),
  ]);

  await writeAuditLog({
    actor: auth.actor,
    action: "GATE_UPDATED",
    entityType: "Gate",
    entityId: gate.id,
    campaignId: params.id,
    after: { ticketTypeCount: validIds.length },
  });

  return NextResponse.json({ ticketTypeIds: validIds });
}
