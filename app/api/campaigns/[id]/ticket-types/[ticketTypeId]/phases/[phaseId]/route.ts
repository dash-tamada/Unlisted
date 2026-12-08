import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { writeAuditLog } from "@/lib/audit";

async function loadPhase(campaignId: string, ticketTypeId: string, phaseId: string) {
  const phase = await prisma.ticketPhase.findUnique({
    where: { id: phaseId },
    include: { ticketType: true, _count: { select: { orders: true, tickets: true } } },
  });
  if (!phase || phase.ticketTypeId !== ticketTypeId || phase.ticketType.campaignId !== campaignId) return null;
  return phase;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string; phaseId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const phase = await loadPhase(params.id, params.ticketTypeId, params.phaseId);
  if (!phase) return NextResponse.json({ error: "Phase not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (typeof body.description === "string" || body.description === null) data.description = body.description ? String(body.description).trim() : null;
  if (typeof body.scheduledStartAt === "string") data.scheduledStartAt = parseISTDateTimeLocal(body.scheduledStartAt);
  if (typeof body.scheduledEndAt === "string") data.scheduledEndAt = parseISTDateTimeLocal(body.scheduledEndAt);
  if (data.scheduledStartAt && data.scheduledEndAt && (data.scheduledEndAt as Date) <= (data.scheduledStartAt as Date)) {
    return NextResponse.json({ error: "End date/time must be after the start." }, { status: 400 });
  }

  if (body.allocation != null) {
    const allocation = Number(body.allocation);
    if (!Number.isInteger(allocation) || allocation < 1) return NextResponse.json({ error: "Enter a valid ticket allocation." }, { status: 400 });
    // Never let a phase's allocation drop below tickets already
    // committed against it (sold + currently held) — that would make
    // soldCount exceed allocation, silently breaking the "never oversell"
    // invariant everything else in this file relies on.
    if (allocation < phase.soldCount) {
      return NextResponse.json({ error: `Allocation can't be lower than the ${phase.soldCount} tickets already sold or held.` }, { status: 400 });
    }
    data.allocation = allocation;
  }

  if (body.price != null) {
    const price = Number(body.price);
    if (!Number.isInteger(price) || price < 0) return NextResponse.json({ error: "Enter a valid price." }, { status: 400 });
    data.price = price;
  }

  if (body.maxPerOrder !== undefined) {
    if (body.maxPerOrder === null || body.maxPerOrder === "") {
      data.maxPerOrder = null;
    } else {
      const maxPerOrder = Number(body.maxPerOrder);
      if (!Number.isInteger(maxPerOrder) || maxPerOrder < 1) return NextResponse.json({ error: "Enter a valid maximum tickets per order." }, { status: 400 });
      data.maxPerOrder = maxPerOrder;
    }
  }

  if (typeof body.autoAdvanceEnabled === "boolean") data.autoAdvanceEnabled = body.autoAdvanceEnabled;
  if (typeof body.groupTicketsEnabled === "boolean") data.groupTicketsEnabled = body.groupTicketsEnabled;

  // Manual status control is deliberately limited to pausing/resuming —
  // ACTIVE/SOLD_OUT/COMPLETED are system-derived by syncTicketType() and
  // forcing them here could contradict what it computes on the very next
  // request.
  if (body.status === "DISABLED") data.status = "DISABLED";
  if (body.status === "UPCOMING" && phase.status === "DISABLED") data.status = "UPCOMING";

  const updated = await prisma.ticketPhase.update({ where: { id: params.phaseId }, data });

  // Only the fields that actually changed, so a PATCH that only flipped
  // `active` doesn't create a noisy diff full of unrelated unchanged
  // values — spec section 21 explicitly calls out "allocation changed" as
  // its own auditable event, so that one gets logged distinctly too.
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const beforeVal = (phase as unknown as Record<string, unknown>)[key];
    const afterVal = (updated as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
      before[key] = beforeVal;
      after[key] = afterVal;
    }
  }
  if (Object.keys(after).length > 0) {
    await writeAuditLog({
      actor: auth.actor,
      action: "allocation" in after ? "TICKET_PHASE_ALLOCATION_CHANGED" : "TICKET_PHASE_UPDATED",
      entityType: "TicketPhase",
      entityId: phase.id,
      campaignId: params.id,
      before,
      after,
    });
  }

  return NextResponse.json({ phase: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string; phaseId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const phase = await loadPhase(params.id, params.ticketTypeId, params.phaseId);
  if (!phase) return NextResponse.json({ error: "Phase not found" }, { status: 404 });

  if (phase._count.orders > 0 || phase._count.tickets > 0) {
    return NextResponse.json({ error: "This phase has real orders against it — disable it instead of deleting." }, { status: 409 });
  }

  await prisma.ticketPhase.delete({ where: { id: params.phaseId } });

  await writeAuditLog({
    actor: auth.actor,
    action: "TICKET_PHASE_DELETED",
    entityType: "TicketPhase",
    entityId: phase.id,
    campaignId: params.id,
    before: { name: phase.name, allocation: phase.allocation, price: phase.price },
  });

  return NextResponse.json({ success: true });
}
