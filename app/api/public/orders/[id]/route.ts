import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeCancellationRefund } from "@/lib/refunds";
import { getRefundGatewayFeeBp } from "@/lib/refund-settings";

/** Polled by the persistent ticket-view page (app/orders/[id]/page.tsx) and
 *  linked to directly from the post-purchase confirmation SMS — reachable
 *  with just the order's cuid, which only ever shows up on the buyer's own
 *  checkout success screen or in the text sent to their own phone. Same
 *  "unguessable id is the access control" model already used by the ticket
 *  QR route and the event-registration success page (see those routes'
 *  own comments) — no customer session required, so the link keeps working
 *  even if the buyer opens it on a different device than the one they
 *  checked out on. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  // R2-14: accepts either the legacy primary-key id (already-sent SMS links
  // keep working) or the high-entropy publicToken every order now also
  // carries — new links use the token.
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
    include: {
      campaign: {
        select: {
          name: true,
          code: true,
          organizerName: true,
          eventDetailBannerUrl: true,
          eventBannerUrl: true,
          venue: true,
          startDate: true,
          endDate: true,
          cancelledAt: true,
          // Only ever need the MOST RECENT reschedule — whether this order
          // still owes a response is decided by comparing its id to
          // order.rescheduleId below.
          reschedules: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
      ticketPhase: { include: { ticketType: { select: { name: true } } } },
      tickets: { select: { id: true, uniqueCode: true, status: true, gate: { select: { name: true } } } },
    },
  });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const campaign = {
    name: order.campaign.name,
    code: order.campaign.code,
    organizerName: order.campaign.organizerName,
    imageUrl: order.campaign.eventDetailBannerUrl || order.campaign.eventBannerUrl,
    venue: order.campaign.venue,
    startDate: order.campaign.startDate,
    endDate: order.campaign.endDate,
    cancelled: !!order.campaign.cancelledAt,
  };

  // Only surfaced when THIS order's rescheduleId still matches the
  // campaign's latest reschedule (an order that already answered an earlier
  // reschedule, or was placed after the latest one, has nothing pending) and
  // it hasn't responded yet — the buyer's ticket page (app/orders/[id]/
  // page.tsx) uses this alone to decide whether to show the Accept/Decline
  // banner at all.
  const latestReschedule = order.campaign.reschedules[0] ?? null;
  const pendingReschedule =
    latestReschedule && order.rescheduleId === latestReschedule.id && !order.rescheduleDecision
      ? {
          previousStartDate: latestReschedule.previousStartDate,
          previousVenue: latestReschedule.previousVenue,
          newStartDate: latestReschedule.newStartDate,
          newVenue: latestReschedule.newVenue,
          venueChanged: latestReschedule.venueChanged,
        }
      : null;

  // A cancelled order is a legitimate thing to land on this page for (the
  // buyer's own SMS link, or My Bookings, still points here) — shown as its
  // own state rather than a generic error, so the buyer can see it really
  // did go through and how much was refunded.
  if (order.status === "CANCELLED") {
    // The Refund row (lib/refunds.ts) is the real source of truth for
    // "did the money actually come back" — Order.refundInitiatedPaise is
    // kept as a display snapshot but no longer carries the status itself.
    // There's normally exactly one Refund per Order at this phase; latest
    // is used defensively in case that ever changes.
    const refund = await prisma.refund.findFirst({ where: { orderId: order.id }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({
      status: order.status,
      orderId: order.id,
      buyerName: order.buyerName,
      cancelledAt: order.cancelledAt,
      // Which of the three cancellation paths this was — lets the page say
      // something more useful than a bare "Cancelled" (e.g. "This event was
      // cancelled by the organiser" vs "You declined the rescheduled date"
      // vs "You cancelled this booking").
      cancelReason: refund?.reason ?? null,
      refundInitiatedPaise: order.refundInitiatedPaise,
      refundStatus: refund?.status ?? "NOT_APPLICABLE",
      refundAmountPaise: refund?.refundAmountPaise ?? order.refundInitiatedPaise ?? 0,
      campaign,
    });
  }

  // Only ever discloses ticket details once the order has actually been
  // paid — a PENDING/PAYMENT_INITIATED order (someone opened Razorpay and
  // never finished) has no tickets to show yet, FAILED/EXPIRED never will,
  // and CANCEL_PENDING is the brief in-flight moment of a cancellation
  // being processed (see lib/refunds.ts#cancelOrder).
  if (order.status !== "PAID") {
    const error =
      order.status === "CANCEL_PENDING" ? "This booking's cancellation is being processed." : "This order hasn't been paid yet.";
    return NextResponse.json({ status: order.status, error }, { status: 409 });
  }

  // Whether the "Cancel Booking" button should even be offered — computed
  // here, not left to the client, so the 24-hours-before-the-event rule is
  // judged against the server's clock rather than whatever the buyer's
  // device thinks the time is.
  const cancellable = !order.campaign.startDate || Date.now() < order.campaign.startDate.getTime() - 24 * 60 * 60 * 1000;

  // Exact pre-confirm numbers for the cancel modal (spec: show Ticket
  // Amount / Transaction Charges Deducted / Refund Amount before the
  // customer confirms, not an estimate) — computed with the same
  // computeCancellationRefund() cancelOrder() itself uses, so this can
  // never disagree with what actually happens on confirm. Only computed
  // when cancellable, since there's nothing to preview otherwise.
  const feeBp = cancellable ? await getRefundGatewayFeeBp() : 0;
  const { feePaise, refundPaise } = cancellable
    ? computeCancellationRefund(order.totalPaise, feeBp)
    : { feePaise: 0, refundPaise: 0 };

  return NextResponse.json({
    status: order.status,
    orderId: order.id,
    buyerName: order.buyerName,
    quantity: order.quantity,
    totalPaise: order.totalPaise,
    paidAt: order.paidAt,
    ticketTypeName: order.ticketPhase.ticketType.name,
    ticketPhaseName: order.ticketPhase.name,
    cancellable,
    refundPreview: cancellable ? { totalPaise: order.totalPaise, feePaise, refundPaise } : null,
    tickets: order.tickets
      .filter((t) => t.status !== "VOID")
      .map((t) => ({ id: t.id, uniqueCode: t.uniqueCode, gateName: t.gate?.name ?? null })),
    pendingReschedule,
    campaign,
  });
}
