import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { releaseReservation } from "@/lib/ticket-phases";

/** Explicit release when a customer backs out of checkout before paying
 *  (closes the tab, clicks back, changes their ticket selection). Not
 *  strictly required for correctness — an abandoned hold releases itself
 *  once it expires (see releaseExpiredReservations) — but releasing
 *  immediately frees the inventory for other buyers right away instead of
 *  making them wait out the full hold window. */
export async function DELETE(req: NextRequest, { params }: { params: { code: string; reservationId: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  // GO-21: proof of ownership. The hold's sessionId is handed back to the
  // client that created it (reservations POST response); require it here so
  // one shopper can't release another shopper's hold just by knowing the
  // reservation id. Accepted from a query param or the JSON body.
  const bodySessionId = await req
    .json()
    .then((b) => (typeof b?.sessionId === "string" ? b.sessionId.trim() : ""))
    .catch(() => "");
  const sessionId = req.nextUrl.searchParams.get("sessionId")?.trim() || bodySessionId;

  const reservation = await prisma.ticketInventoryReservation.findUnique({
    where: { id: params.reservationId },
    include: { ticketPhase: { include: { ticketType: true } } },
  });
  if (!reservation || reservation.ticketPhase.ticketType.campaignId !== campaign.id) {
    return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
  }
  if (!sessionId || sessionId !== reservation.sessionId) {
    return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
  }

  await releaseReservation(params.reservationId);
  return NextResponse.json({ success: true });
}
