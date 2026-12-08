import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { holdInventory } from "@/lib/ticket-phases";
import { rateLimitByIp } from "@/lib/rate-limit";

/** Creates a short-lived inventory hold — the checkout step between
 *  "customer picked tickets" and "customer paid" (Phase 3 wires the actual
 *  payment on top of this). Every request here goes through
 *  holdInventory()'s atomic conditional-update, so this is the one place
 *  in the whole app that can ever increment a phase's committed count —
 *  no other route touches TicketPhase.soldCount directly. */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "reservations", 20, 60);
  if (limited) return limited;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
    if (!campaign || campaign.status !== "LIVE") {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const ticketPhaseId = typeof body.ticketPhaseId === "string" ? body.ticketPhaseId : null;
    const groupTicketPackageId = typeof body.groupTicketPackageId === "string" ? body.groupTicketPackageId : null;
    const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : randomUUID();

    if (!ticketPhaseId) return NextResponse.json({ error: "ticketPhaseId is required." }, { status: 400 });

    const phase = await prisma.ticketPhase.findUnique({ where: { id: ticketPhaseId }, include: { ticketType: true } });
    if (!phase || phase.ticketType.campaignId !== campaign.id) {
      return NextResponse.json({ error: "Ticket phase not found for this event." }, { status: 404 });
    }

    // Group purchases always consume personCount tickets from the SAME
    // phase pool — quantity is derived from the package here, not trusted
    // from the client, so it can never be tampered with to claim a
    // different amount of inventory than the package actually represents.
    let quantity: number;
    if (groupTicketPackageId) {
      const pkg = await prisma.groupTicketPackage.findUnique({ where: { id: groupTicketPackageId } });
      if (!pkg || pkg.ticketPhaseId !== ticketPhaseId || !pkg.active) {
        return NextResponse.json({ error: "Group package not found for this phase." }, { status: 404 });
      }
      quantity = pkg.personCount;
    } else {
      quantity = Number(body.quantity);
      // GO-18: must be a positive INTEGER — a fractional value like 1.5
      // otherwise passes this check and only fails later at the integer
      // column as an unhandled 500.
      if (!Number.isInteger(quantity) || quantity < 1) {
        return NextResponse.json({ error: "Enter how many tickets to reserve." }, { status: 400 });
      }
    }

    const result = await holdInventory({ ticketPhaseId, groupTicketPackageId, quantity, sessionId });
    if (!result.ok) {
      const messages: Record<typeof result.reason, string> = {
        PHASE_NOT_ACTIVE: "This ticket phase isn't currently on sale.",
        INSUFFICIENT_INVENTORY: "Not enough tickets remaining for that quantity.",
        EXCEEDS_MAX_PER_ORDER: "That's more than the maximum tickets allowed per order for this phase.",
      };
      return NextResponse.json({ error: messages[result.reason] }, { status: 409 });
    }

    return NextResponse.json({ reservationId: result.reservationId, expiresAt: result.expiresAt, sessionId }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not reserve tickets.", { exposeDetail: false });
  }
}
