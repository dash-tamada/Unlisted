import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { parsePercentToBp } from "@/lib/gst";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const ticketType = await prisma.ticketType.findUnique({
    where: { id: params.ticketTypeId },
    include: { gates: { include: { gate: { select: { id: true, name: true } } } } },
  });
  if (!ticketType || ticketType.campaignId !== params.id) return NextResponse.json({ error: "Ticket type not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: {
    name?: string;
    description?: string | null;
    showUpcomingPhasePricing?: boolean;
    active?: boolean;
    gstEnabled?: boolean;
    cgstRateBp?: number;
    sgstRateBp?: number;
    priceIncludesGst?: boolean;
    hsnSacCode?: string | null;
  } = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (typeof body.description === "string" || body.description === null) data.description = body.description ? String(body.description).trim() : null;
  if (typeof body.showUpcomingPhasePricing === "boolean") data.showUpcomingPhasePricing = body.showUpcomingPhasePricing;
  if (typeof body.active === "boolean") data.active = body.active;

  // ---- GST, per ticket type ----
  // Percentages arrive as human-typed strings ("2.5") and are converted to
  // basis points here, at the boundary — nothing downstream ever handles a
  // fractional percent. Setting gstEnabled true marks this type as
  // deliberately configured, which is what stops resolveTicketTypeGst() from
  // falling back to the campaign default (including for a type an admin has
  // deliberately set to 0%).
  if (typeof body.gstEnabled === "boolean") data.gstEnabled = body.gstEnabled;
  if (body.cgstPercent !== undefined) {
    const bp = parsePercentToBp(body.cgstPercent);
    if (bp === null) return NextResponse.json({ error: "Enter a valid CGST percentage between 0 and 50." }, { status: 400 });
    data.cgstRateBp = bp;
  }
  if (body.sgstPercent !== undefined) {
    const bp = parsePercentToBp(body.sgstPercent);
    if (bp === null) return NextResponse.json({ error: "Enter a valid SGST percentage between 0 and 50." }, { status: 400 });
    data.sgstRateBp = bp;
  }
  if (typeof body.priceIncludesGst === "boolean") data.priceIncludesGst = body.priceIncludesGst;
  if (body.hsnSacCode !== undefined) {
    const sac = typeof body.hsnSacCode === "string" ? body.hsnSacCode.trim() : "";
    data.hsnSacCode = sac || null;
  }

  // ---- Gate mapping (TicketTypeGate) ----
  // `gateIds`, when present, is the FULL desired set — the client always
  // sends every gate this type should be linked to, not a delta. Validated
  // against this campaign's own gates so a request can't link a type to a
  // gate belonging to a different event. This is what `finalizePaidOrder`
  // (lib/tickets.ts) later reads to decide which gate a purchased ticket is
  // issued against, and what the check-in route enforces for Gate Staff.
  let gateNamesBefore: string[] | null = null;
  let gateNamesAfter: string[] | null = null;
  if (Array.isArray(body.gateIds)) {
    // Built with a plain loop rather than .filter(...) + a type-predicate —
    // that combination left `requestedIds` inferred as `unknown[]` (body is
    // untyped JSON), which Prisma's `in:` filter below rejects at compile
    // time. The explicit `string[]` annotation plus per-item `typeof`
    // narrowing here sidesteps that inference entirely.
    const requestedIds: string[] = [];
    for (const id of body.gateIds) {
      if (typeof id === "string" && !requestedIds.includes(id)) requestedIds.push(id);
    }
    if (requestedIds.length > 0) {
      const validGates = await prisma.gate.findMany({ where: { id: { in: requestedIds }, campaignId: params.id } });
      if (validGates.length !== requestedIds.length) {
        return NextResponse.json({ error: "One or more gates weren't found on this event." }, { status: 400 });
      }
    }
    const currentIds = ticketType.gates.map((g) => g.gateId);
    const toAdd = requestedIds.filter((id) => !currentIds.includes(id));
    const toRemove = currentIds.filter((id) => !requestedIds.includes(id));
    if (toAdd.length > 0 || toRemove.length > 0) {
      gateNamesBefore = ticketType.gates.map((g) => g.gate.name);
      await prisma.$transaction([
        ...(toRemove.length > 0
          ? [prisma.ticketTypeGate.deleteMany({ where: { ticketTypeId: params.ticketTypeId, gateId: { in: toRemove } } })]
          : []),
        ...(toAdd.length > 0
          ? [
              prisma.ticketTypeGate.createMany({
                data: toAdd.map((gateId) => ({ ticketTypeId: params.ticketTypeId, gateId })),
              }),
            ]
          : []),
      ]);
      const refreshed = await prisma.ticketType.findUnique({
        where: { id: params.ticketTypeId },
        include: { gates: { include: { gate: { select: { name: true } } } } },
      });
      gateNamesAfter = refreshed?.gates.map((g) => g.gate.name) ?? [];
    }
  }

  const updated = await prisma.ticketType.update({ where: { id: params.ticketTypeId }, data });

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const beforeVal = (ticketType as unknown as Record<string, unknown>)[key];
    const afterVal = (updated as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
      before[key] = beforeVal;
      after[key] = afterVal;
    }
  }
  if (gateNamesAfter !== null) {
    before.gates = gateNamesBefore;
    after.gates = gateNamesAfter;
  }
  if (Object.keys(after).length > 0) {
    await writeAuditLog({ actor: auth.actor, action: "TICKET_TYPE_UPDATED", entityType: "TicketType", entityId: ticketType.id, campaignId: params.id, before, after });
  }

  const gates = await prisma.ticketTypeGate.findMany({
    where: { ticketTypeId: params.ticketTypeId },
    include: { gate: { select: { id: true, name: true } } },
  });

  return NextResponse.json({ ticketType: { ...updated, gates: gates.map((g) => ({ id: g.gate.id, name: g.gate.name })) } });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const ticketType = await prisma.ticketType.findUnique({
    where: { id: params.ticketTypeId },
    include: { phases: { include: { _count: { select: { orders: true, tickets: true } } } } },
  });
  if (!ticketType || ticketType.campaignId !== params.id) return NextResponse.json({ error: "Ticket type not found" }, { status: 404 });

  // Any phase with real orders/tickets against it blocks deletion at the
  // database level too (TicketPhase -> Order/Ticket is onDelete: Restrict)
  // — this just gives a clear message instead of a raw constraint error.
  const hasSales = ticketType.phases.some((p) => p._count.orders > 0 || p._count.tickets > 0);
  if (hasSales) {
    return NextResponse.json({ error: "This ticket type has real orders against it — disable it instead of deleting." }, { status: 409 });
  }

  // Seating layout guard. The FK is onDelete: SetNull, so deleting would never
  // corrupt anything — but it WOULD silently turn a mapped zone into a blank
  // shape on a live venue map, which the admin would only discover from a
  // confused customer. So the first attempt reports the mapped zones and
  // stops; the client re-sends with ?unmapLayoutZones=1 once the admin has
  // agreed to it.
  const mappedZones = await prisma.eventLayoutElement.findMany({
    where: { ticketTypeId: params.ticketTypeId },
    select: { id: true, name: true },
  });
  const unmapConfirmed = req.nextUrl.searchParams.get("unmapLayoutZones") === "1";

  if (mappedZones.length > 0 && !unmapConfirmed) {
    return NextResponse.json(
      {
        error: "This ticket type is currently mapped to the seating layout.",
        layoutConflict: {
          zoneCount: mappedZones.length,
          zoneNames: mappedZones.map((z: { name: string }) => z.name),
        },
      },
      { status: 409 }
    );
  }

  // Explicitly clear the mappings rather than relying on the FK's SET NULL, so
  // the zones are left in a known state (unmapped, still drawn, ready to be
  // re-pointed) regardless of how the database is configured.
  if (mappedZones.length > 0) {
    await prisma.eventLayoutElement.updateMany({
      where: { ticketTypeId: params.ticketTypeId },
      data: { ticketTypeId: null },
    });
  }

  await prisma.ticketType.delete({ where: { id: params.ticketTypeId } });

  await writeAuditLog({
    actor: auth.actor,
    action: "TICKET_TYPE_DELETED",
    entityType: "TicketType",
    entityId: ticketType.id,
    campaignId: params.id,
    before: { name: ticketType.name, unmappedLayoutZones: mappedZones.length },
  });

  return NextResponse.json({ success: true, unmappedLayoutZones: mappedZones.length });
}
