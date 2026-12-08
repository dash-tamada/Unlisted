import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const ticketType = await prisma.ticketType.findUnique({ where: { id: params.ticketTypeId } });
  if (!ticketType || ticketType.campaignId !== params.id) return NextResponse.json({ error: "Ticket type not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() || null : null;
  const allocation = Number(body.allocation);
  const price = Number(body.price);
  const maxPerOrder = body.maxPerOrder != null && body.maxPerOrder !== "" ? Number(body.maxPerOrder) : null;
  const autoAdvanceEnabled = body.autoAdvanceEnabled === true;
  const groupTicketsEnabled = body.groupTicketsEnabled === true;

  if (name.length < 1) return NextResponse.json({ error: "Phase name is required." }, { status: 400 });
  // GO-16/GO-18: allocation, price and maxPerOrder are integer columns
  // (allocation Int, price Int rupees, maxPerOrder Int?). Number.isFinite let a
  // fractional value like 1.5 through, which then failed at the integer column
  // as an unhandled 500 — require whole numbers up front.
  if (!Number.isInteger(allocation) || allocation < 1) return NextResponse.json({ error: "Enter a valid ticket allocation." }, { status: 400 });
  if (!Number.isInteger(price) || price < 0) return NextResponse.json({ error: "Enter a valid price." }, { status: 400 });
  if (maxPerOrder != null && (!Number.isInteger(maxPerOrder) || maxPerOrder < 1)) {
    return NextResponse.json({ error: "Enter a valid maximum tickets per order, or leave it blank." }, { status: 400 });
  }
  if (typeof body.scheduledStartAt !== "string" || typeof body.scheduledEndAt !== "string") {
    return NextResponse.json({ error: "Start and end date/time are required." }, { status: 400 });
  }

  const scheduledStartAt = parseISTDateTimeLocal(body.scheduledStartAt);
  const scheduledEndAt = parseISTDateTimeLocal(body.scheduledEndAt);
  if (scheduledEndAt <= scheduledStartAt) {
    return NextResponse.json({ error: "End date/time must be after the start." }, { status: 400 });
  }

  const last = await prisma.ticketPhase.findFirst({ where: { ticketTypeId: params.ticketTypeId }, orderBy: { sequence: "desc" } });
  const sequence = (last?.sequence ?? 0) + 1;

  const phase = await prisma.ticketPhase.create({
    data: {
      ticketTypeId: params.ticketTypeId,
      name,
      description,
      scheduledStartAt,
      scheduledEndAt,
      allocation,
      price,
      maxPerOrder,
      autoAdvanceEnabled,
      groupTicketsEnabled,
      sequence,
      status: "UPCOMING",
    },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "TICKET_PHASE_CREATED",
    entityType: "TicketPhase",
    entityId: phase.id,
    campaignId: params.id,
    after: { name: phase.name, allocation: phase.allocation, price: phase.price, sequence: phase.sequence, autoAdvanceEnabled: phase.autoAdvanceEnabled },
  });

  return NextResponse.json({ phase }, { status: 201 });
}
