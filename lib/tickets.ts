import { prisma } from "./prisma";
import { generateUniqueTicketCode } from "./event-code";
import { releaseReservation } from "./ticket-phases";
import { recordAnalyticsEventSafe } from "./analytics";
import { ANALYTICS_EVENT_TYPES } from "./analytics-events";
import { issueInvoiceNumber } from "./invoice";
import { markCouponRedeemed, releaseCouponClaim } from "./coupons";
import { sendSms, normalizeWhatsAppNumber } from "./twilio";
import {
  sendPinnacleTicketConfirmation,
  sendPinnaclePaymentDeclined,
} from "./pinnacle-whatsapp";
import { orderPublicUrl, campaignPublicUrl } from "./slug";
import { formatLongDateIST, formatTimeIST } from "./ist-time";
import { syncPaidOrderBuyerToCompanyContact } from "./broadcast-contacts";

/**
 * Order finalization — the single place a native ticket Order is ever
 * moved to PAID/FAILED/REFUNDED and Ticket rows are ever created. Both the
 * client-side post-payment verify route AND the Razorpay webhook call
 * finalizePaidOrder() for the exact same order; whichever gets there
 * first wins, and the other becomes a safe no-op. That's what makes
 * duplicate webhook deliveries (Razorpay explicitly documents these as
 * possible and expected) incapable of creating duplicate tickets: the
 * atomic conditional updateMany on Order.status is the only door, and it
 * only opens once per order.
 */

export type FinalizeResult =
  | { alreadyProcessed: true }
  | { alreadyProcessed: false; ticketIds: string[] };

/** Moves a PENDING/PAYMENT_INITIATED Order to PAID, consumes its
 *  reservation, and issues one Ticket row per unit purchased — or, if this
 *  Order was already finalized by an earlier call (the other of
 *  verify-route/webhook, or a retried webhook delivery), does nothing and
 *  reports that instead of ever issuing a second batch of tickets. */
export async function finalizePaidOrder(
  orderId: string,
  // razorpayPaymentId is optional so a zero-value order (a fully-discounted
  // coupon, or a ticket type priced at ₹0) can be finalized the same way
  // without ever touching Razorpay — see the free-order branch in
  // /api/public/campaigns/[code]/checkout/route.ts, which calls this
  // directly with no payment details at all.
  payment: { razorpayPaymentId?: string; razorpaySignature?: string }
): Promise<FinalizeResult> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, status: { in: ["PENDING", "PAYMENT_INITIATED"] } },
    data: {
      status: "PAID",
      paidAt: new Date(),
      razorpayPaymentId: payment.razorpayPaymentId ?? null,
      razorpaySignature: payment.razorpaySignature ?? null,
    },
  });
  if (claimed.count === 0) return { alreadyProcessed: true };

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      reservation: true,
      ticketPhase: { include: { ticketType: { include: { gates: true } } } },
      campaign: { select: { code: true, name: true, startDate: true, venue: true, venueLink: true, organizationId: true } },
    },
  });
  if (!order) return { alreadyProcessed: true }; // defensive — shouldn't happen given the claim above just succeeded

  if (order.reservation) {
    await prisma.ticketInventoryReservation.updateMany({
      where: { id: order.reservation.id, status: "HELD" },
      data: { status: "CONSUMED" },
    });
  }

  // Settle the coupon claim: RESERVED -> REDEEMED. The use was already
  // counted against the limit back at checkout, so this changes no counter —
  // it only records that the claim actually converted. Safe to reach twice
  // (verify route + webhook) because it only transitions from RESERVED.
  if (order.couponId) {
    await markCouponRedeemed(order.id);
  }

  // Issue the tax invoice number now, and only now. Guarded by the atomic
  // status claim above, which can succeed exactly once per order, so the
  // campaign's invoice counter advances exactly once per paid order — no
  // duplicates from a racing webhook, and no gaps from the many orders that
  // are created and then abandoned without ever being paid.
  //
  // Deliberately best-effort: if numbering somehow fails, the customer still
  // gets their tickets and the order is still PAID. An un-numbered paid order
  // is a visible, fixable gap in the GSTR report; a failed ticket issue after
  // a successful payment is a support incident.
  if (order.gstApplied && !order.invoiceNumber) {
    try {
      const invoice = await issueInvoiceNumber();
      if (invoice) {
        await prisma.order.updateMany({
          where: { id: order.id, invoiceNumber: null },
          data: { invoiceNumber: invoice.invoiceNumber, invoiceSeq: invoice.invoiceSeq, invoicedAt: invoice.invoicedAt },
        });
      }
    } catch {
      // Swallowed on purpose — see above.
    }
  }

  // A ticket type may allow more than one gate (TicketTypeGate) — a real
  // per-ticket gate picker is future work; for now every ticket in an
  // order is issued against the first configured gate, or none if the
  // event hasn't set one up (gate-scoping is opt-in, not required to sell
  // tickets).
  const gateId = order.ticketPhase.ticketType.gates[0]?.gateId ?? null;

  const ticketIds: string[] = [];
  for (let i = 0; i < order.quantity; i++) {
    const uniqueCode = await generateUniqueTicketCode();
    const ticket = await prisma.ticket.create({
      data: {
        orderId: order.id,
        campaignId: order.campaignId,
        ticketPhaseId: order.ticketPhaseId,
        gateId,
        uniqueCode,
        status: "VALID",
      },
    });
    ticketIds.push(ticket.id);
  }

  // Text the buyer their ticket confirmation + a link back to the event
  // page. Best-effort and deliberately non-blocking, same reasoning as the
  // invoice-numbering block above: a customer who paid successfully must
  // never see their order fail just because Twilio (or its
  // TWILIO_SMS_FROM_NUMBER config) is unavailable — they still have this
  // confirmation on-screen, and can always come back to /bookings. Skipped
  // outright for a malformed/missing buyerMobile so it never throws on a
  // legacy or manually-created order.
  if (/^\+\d{8,15}$/.test(order.buyerMobile)) {
    try {
      // Links straight to this order's own ticket-view page (QR codes and
      // all) — not just the general event page — so tapping the text takes
      // the buyer directly to what they need at the door, and still works
      // days later, not just in the instant right after paying. See
      // lib/slug.ts#orderPublicUrl and app/orders/[id]/page.tsx.
      const ticketUrl = orderPublicUrl(order.publicToken);
      const ticketWord = ticketIds.length === 1 ? "ticket" : "tickets";
      await sendSms(
        order.buyerMobile,
        `Hi ${order.buyerName}, your ${ticketIds.length} ${ticketWord} for ${order.campaign.name} ${
          ticketIds.length === 1 ? "is" : "are"
        } confirmed! View your ticket & QR code: ${ticketUrl}`
      );
    } catch (err) {
      // Swallowed on purpose — see above. Logged so a missing
      // TWILIO_SMS_FROM_NUMBER shows up in Vercel logs instead of silently
      // never sending anything.
      console.error("[finalizePaidOrder] Ticket confirmation SMS failed", err);
    }
  }

  // Same confirmation, over WhatsApp — in addition to the SMS above, not
  // instead of it, so a WhatsApp-side failure (unapproved template, no
  // TWILIO_WHATSAPP_FROM_NUMBER, the number not being on WhatsApp, etc.)
  // never costs the buyer their SMS. Booking ID matches exactly what
  // app/orders/[id]/page.tsx and the checkout success screen show (last 8
  // chars of the order id) — see components/public/NativeTicketCheckout.tsx
  // for why that had to be made consistent across all three places.
  //
  // One message PER ORDER, via the Pinnacle `ticket_confirmation` template
  // (see lib/pinnacle-whatsapp.ts) — variable {{6}} links to the order's
  // ticket page, which shows every ticket's own real, changing QR code
  // (app/orders/[id]/page.tsx).
  //
  // normalizeWhatsAppNumber accepts a bare 10-digit number or one missing
  // its leading "+" as well as an already-E.164 one, since buyerMobile on
  // very old/manually-created orders may not be in +91 form even though the
  // current checkout flow always stores it that way.
  //
  // Variable "4" (Date & Time) uses formatLongDateIST/formatTimeIST (see
  // lib/ist-time.ts), NOT date-fns' format() directly — this function runs
  // server-side, and Vercel's Node runtime defaults to UTC, so a plain
  // date-fns format() on an 8:00 PM IST event rendered as "2:30 PM" (a
  // straight 5.5-hour offset) in the delivered WhatsApp message. The
  // storefront's client-rendered pages never showed this because a
  // visitor's own browser is already in IST; this server-composed message
  // needs the timezone made explicit the same way EventDetailsContent.tsx
  // already does.
  const whatsAppNumber = normalizeWhatsAppNumber(order.buyerMobile);
  if (whatsAppNumber) {
    try {
      await sendPinnacleTicketConfirmation({
        toE164: whatsAppNumber,
        buyerName: order.buyerName,
        eventName: order.campaign.name,
        bookingId: order.id.slice(-8).toUpperCase(),
        dateTime: order.campaign.startDate
          ? `${formatLongDateIST(order.campaign.startDate)}, ${formatTimeIST(order.campaign.startDate)}`
          : "TBA",
        venue: order.campaign.venue || "TBA",
        ticketUrl: orderPublicUrl(order.publicToken),
        // Venue maps/directions link {{7}} — falls back to the event page so
        // the template variable is never empty for an event with no link set.
        venueLink: order.campaign.venueLink || campaignPublicUrl(order.campaign.code),
      });
    } catch (err) {
      // Swallowed on purpose, same reasoning as the SMS block above —
      // logged so a missing PINNACLE_API_KEY, an unapproved template, or a
      // number not on WhatsApp shows up in Vercel logs instead of silently
      // never sending anything.
      console.error("[finalizePaidOrder] Ticket confirmation WhatsApp message failed", err);
    }
  }

  // Auto-sync this buyer into Master Data (CompanyContact) so they're
  // findable/pickable from the Campaign broadcast's "Pick from existing /
  // Master Data contacts" search box, and from Master Data's own Company
  // Data tab, without anyone having to re-upload past buyers by hand — see
  // lib/broadcast-contacts.ts#syncPaidOrderBuyerToCompanyContact for the
  // dedup rule. Best-effort, same reasoning as the SMS/WhatsApp sends
  // above: a buyer who successfully paid must never see their order fail
  // just because this sync had a problem.
  try {
    await syncPaidOrderBuyerToCompanyContact({
      buyerName: order.buyerName,
      buyerMobile: order.buyerMobile,
      organizationId: order.campaign.organizationId,
      campaignName: order.campaign.name,
    });
  } catch (err) {
    console.error("[finalizePaidOrder] Master Data contact sync failed", err);
  }

  // Sourced from the reservation created back when the customer first held
  // these tickets (see /api/public/campaigns/[code]/reservations) — this is
  // the same browser-session id lib/analytics-client.ts generated for that
  // visitor, so PAYMENT_SUCCESS/TICKET_ISSUED land in the same funnel
  // session as their earlier EVENT_PAGE_VIEW/TICKET_SELECTED/
  // CHECKOUT_STARTED events, instead of appearing as an orphaned session.
  const analyticsSessionId = order.reservation?.sessionId ?? `order:${order.id}`;
  await recordAnalyticsEventSafe({
    campaignId: order.campaignId,
    eventType: ANALYTICS_EVENT_TYPES.PAYMENT_SUCCESS,
    sessionId: analyticsSessionId,
    orderId: order.id,
    ticketPhaseId: order.ticketPhaseId,
    metadata: { quantity: order.quantity, totalAmount: order.totalAmount },
  });
  await recordAnalyticsEventSafe({
    campaignId: order.campaignId,
    eventType: ANALYTICS_EVENT_TYPES.TICKET_ISSUED,
    sessionId: analyticsSessionId,
    orderId: order.id,
    ticketPhaseId: order.ticketPhaseId,
    metadata: { ticketCount: ticketIds.length },
  });

  return { alreadyProcessed: false, ticketIds };
}

/** Marks a payment attempt as failed without touching inventory — the
 *  reservation stays HELD so the same customer can retry payment against
 *  the same order/hold within its expiry window (Razorpay allows repeat
 *  attempts against one Order until it's paid or the order itself
 *  expires). If they never retry, the hold still expires and releases
 *  itself on schedule via releaseExpiredReservations — nothing here needs
 *  to force that early. Idempotent: only transitions from
 *  PENDING/PAYMENT_INITIATED, so a duplicate payment.failed delivery (or
 *  one arriving after the order already succeeded some other way) is a
 *  no-op. */
export async function markOrderFailed(orderId: string, reason: string): Promise<void> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, status: { in: ["PENDING", "PAYMENT_INITIATED"] } },
    data: { status: "FAILED", paymentFailureReason: reason },
  });
  if (claimed.count === 0) return; // already resolved some other way (or a retried webhook delivery) — don't re-fire the event

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { reservation: true, campaign: { select: { name: true, code: true } } },
  });
  if (!order) return;

  // Return the coupon use to the pool — the same way the ticket hold is left
  // to expire and release itself. A failed payment must not permanently burn
  // one of a limited coupon's redemptions, or a run of card declines would
  // silently exhaust a "first 100" promotion without anyone benefiting.
  if (order.couponId) {
    await releaseCouponClaim(order.id, `PAYMENT_FAILED: ${reason}`);
  }

  await recordAnalyticsEventSafe({
    campaignId: order.campaignId,
    eventType: ANALYTICS_EVENT_TYPES.PAYMENT_FAILED,
    sessionId: order.reservation?.sessionId ?? `order:${order.id}`,
    orderId: order.id,
    ticketPhaseId: order.ticketPhaseId,
    metadata: { reason },
  });

  // Let the buyer know their payment didn't go through, over WhatsApp —
  // best-effort and non-blocking, same reasoning as the ticket-confirmation
  // sends above: a WhatsApp-side failure must never stop the order from
  // being marked FAILED (it already is, by this point). Links back to the
  // event page so they can simply try booking again.
  const declinedNumber = normalizeWhatsAppNumber(order.buyerMobile);
  if (declinedNumber) {
    try {
      await sendPinnaclePaymentDeclined({
        toE164: declinedNumber,
        buyerName: order.buyerName,
        eventName: order.campaign.name,
        retryUrl: campaignPublicUrl(order.campaign.code),
      });
    } catch (err) {
      console.error("[markOrderFailed] Payment declined WhatsApp message failed", err);
    }
  }
}

/** Handles a refund confirmed by Razorpay (refund.processed): flips the
 *  Order to REFUNDED and voids every Ticket issued against it so gate
 *  check-in correctly rejects them, without deleting either row — both
 *  stay as an auditable record of what was sold and then refunded.
 *  Idempotent (only transitions from PAID) and does not release the
 *  original hold back into sellable inventory — a refunded ticket seat
 *  should not silently reappear as available without deliberate admin
 *  action, since the event may already be at capacity for legitimate
 *  operational reasons (seating, print quantities, etc.). */
export async function markOrderRefunded(orderId: string): Promise<void> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, status: "PAID" },
    data: { status: "REFUNDED" },
  });
  if (claimed.count === 0) return;

  await prisma.ticket.updateMany({ where: { orderId, status: { not: "VOID" } }, data: { status: "VOID" } });
}

/** Explicit cancel path for an Order that hasn't been paid yet (customer
 *  backs out, or an admin cancels a stuck PENDING order) — releases the
 *  linked reservation the same way letting it expire naturally would.
 *  Exported for completeness/future admin tooling; not yet wired to a
 *  route in this phase. */
export async function cancelUnpaidOrder(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { reservation: true } });
  if (!order || order.status === "PAID" || order.status === "REFUNDED") return;
  await prisma.order.updateMany({
    where: { id: orderId, status: { in: ["PENDING", "PAYMENT_INITIATED", "FAILED"] } },
    data: { status: "EXPIRED" },
  });
  if (order.reservation) await releaseReservation(order.reservation.id);
  if (order.couponId) await releaseCouponClaim(order.id, "ORDER_CANCELLED");
}
