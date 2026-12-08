import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { refundPayment } from "./razorpay";
import { getRefundGatewayFeeBp } from "./refund-settings";
import { writeAuditLog, type AuditActorInput } from "./audit";
import { sendBookingCancelledEmail } from "./brevo";
import { normalizeWhatsAppNumber } from "./twilio";
import { sendPinnacleCancellation, sendPinnacleEventCancellation } from "./pinnacle-whatsapp";

const CANCELLATION_CUTOFF_MS = 24 * 60 * 60 * 1000; // 24 hours before the event

export type RefundStatus = "NOT_APPLICABLE" | "INITIATED" | "PROCESSING" | "REFUNDED" | "FAILED";

// "CUSTOMER_CANCELLATION" — a buyer (or admin on their behalf) cancels one
// booking, refunded minus the platform's configured gateway fee.
// "EVENT_CANCELLED" — the organiser calls off the whole event; every PAID
// order gets a full refund, no deduction. See cancelEntireEvent below.
// "EVENT_POSTPONED_CUSTOMER_REFUND" — the organiser rescheduled the event
// and this buyer chose a refund instead of keeping their ticket; also a
// full refund, no deduction — see app/api/public/orders/[id]/
// reschedule-response/route.ts.
export type RefundReason = "CUSTOMER_CANCELLATION" | "EVENT_CANCELLED" | "EVENT_POSTPONED_CUSTOMER_REFUND";

/** Pure — computes the fee deduction + refund amount for a customer-
 *  initiated cancellation, from the platform's configured gateway-fee
 *  basis points (Admin -> Settings -> Cancellations & Refunds,
 *  SiteSettings.refundGatewayFeeBp). Used by BOTH cancelOrder() below and
 *  the pre-confirm preview (app/api/public/orders/[id]/route.ts's
 *  refundPreview field) so the number a customer sees before confirming
 *  can never disagree with what they actually get. */
export function computeCancellationRefund(totalPaise: number, feeBp: number): { feePaise: number; refundPaise: number } {
  const feePaise = Math.round((totalPaise * feeBp) / 10000);
  const refundPaise = Math.max(0, totalPaise - feePaise);
  return { feePaise, refundPaise };
}

export type CancelOrderResult =
  | {
      ok: true;
      refundId: string;
      refundStatus: RefundStatus;
      refundAmountPaise: number;
      feePaise: number;
      ticketsVoided: number;
    }
  | {
      ok: false;
      reason: "NOT_FOUND" | "NOT_PAID" | "ALREADY_CANCELLED" | "TOO_LATE" | "PAYMENT_MISSING";
      message: string;
    };

function gatewayErrorJson(err: unknown): Prisma.InputJsonValue {
  if (err instanceof Error) return { message: err.message, name: err.name };
  return { message: String(err) };
}

async function markRefundFailed(refundId: string, failureReason: string, gatewayError: unknown): Promise<void> {
  await prisma.refund.update({
    where: { id: refundId },
    data: {
      status: "FAILED",
      failureReason,
      failureGatewayError: gatewayErrorJson(gatewayError),
      attemptedAt: new Date(),
    },
  });
}

/**
 * Cancels a PAID native ticket order and refunds it via Razorpay, minus the
 * platform's configured gateway-fee deduction — the single cancellation
 * path both the customer-facing (/api/public/orders/[id]/cancel) and
 * admin-facing (/api/campaigns/[id]/orders/[orderId]/cancel) routes call.
 *
 * Whole-order only — there is no partial/per-ticket cancellation yet.
 * Blocked once the event is within 24 hours.
 *
 * Race-safe against a double-click or two simultaneous requests: the
 * PAID -> CANCEL_PENDING transition below is an atomic conditional
 * updateMany (same pattern as finalizePaidOrder/markOrderFailed in
 * lib/tickets.ts), so only one caller ever proceeds past this point.
 *
 * Every one of these — voiding the tickets, releasing the inventory back
 * onto the phase, and creating the Refund record — commits as soon as the
 * cancellation itself is claimed. The Razorpay refund call happens AFTER
 * that and is deliberately non-fatal to the cancellation: if it throws,
 * the booking stays CANCELLED (the customer's seat is released either
 * way) and only the Refund row is marked FAILED for retry — see
 * app/api/admin/refunds/[refundId]/retry/route.ts. This is a deliberate
 * change from this function's earlier behavior, which rolled the whole
 * order back to PAID on a refund failure; that meant a gateway hiccup
 * silently un-cancelled the booking, which is the wrong failure mode —
 * the customer already confirmed they don't want the ticket.
 *
 * A successful Razorpay call moves Refund.status to PROCESSING, not
 * REFUNDED — REFUNDED is only ever set once the `refund.processed`
 * webhook confirms the money actually moved (app/api/webhooks/razorpay/
 * route.ts), never just because the API call was accepted.
 */
export async function cancelOrder(
  orderId: string,
  opts: {
    role: "CUSTOMER" | "ADMIN" | "SYSTEM";
    reason?: string;
    actor: AuditActorInput;
    requestedByName?: string | null;
    /** Refund.reason to record — defaults to "CUSTOMER_CANCELLATION". */
    refundReason?: RefundReason;
    /** Skip the platform's configured gateway-fee deduction and refund the
     *  full amount instead. Used by the organiser-driven paths below (the
     *  buyer didn't choose to cancel, so a fee deduction wouldn't be fair) —
     *  leave undefined for the normal customer-initiated fee-deducted path. */
    feeBpOverride?: number;
    /** Skip the "must cancel 24h before the event" cutoff — meaningless for
     *  an organiser-driven cancellation/reschedule, which can happen at any
     *  time no matter how close the event is. */
    bypassCutoff?: boolean;
    /** Suppress this function's own WhatsApp cancellation notice (the
     *  generic "your booking was cancelled" message) so the caller can send
     *  a purpose-built one instead — used by cancelEntireEvent, which sends
     *  a clearer "this EVENT was cancelled" message per buyer. The email
     *  notification is unaffected (its generic wording reads fine either
     *  way and isn't subject to Meta template constraints). */
    skipWhatsApp?: boolean;
  }
): Promise<CancelOrderResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { campaign: { select: { id: true, name: true, startDate: true } } },
  });
  if (!order) return { ok: false, reason: "NOT_FOUND", message: "Booking not found." };

  if (order.status === "CANCELLED" || order.status === "CANCEL_PENDING") {
    return { ok: false, reason: "ALREADY_CANCELLED", message: "This booking has already been cancelled." };
  }
  if (order.status !== "PAID") {
    return { ok: false, reason: "NOT_PAID", message: "Only a paid booking can be cancelled." };
  }
  // A free order (a ₹0 ticket type, or a coupon that discounted it fully —
  // see the free-order branch in the checkout route) never has a Razorpay
  // payment to begin with, by design (see lib/tickets.ts#finalizePaidOrder,
  // which accepts an empty `payment` object for exactly this case). There's
  // nothing to refund, so it's only actually missing a payment record when
  // there was money to collect in the first place.
  if (order.totalPaise > 0 && !order.razorpayPaymentId) {
    return { ok: false, reason: "PAYMENT_MISSING", message: "No payment record found for this booking — contact support." };
  }

  if (!opts.bypassCutoff && order.campaign.startDate) {
    const cutoff = order.campaign.startDate.getTime() - CANCELLATION_CUTOFF_MS;
    if (Date.now() >= cutoff) {
      return {
        ok: false,
        reason: "TOO_LATE",
        message: "Cancellations must be made at least 24 hours before the event starts.",
      };
    }
  }

  // Atomic claim — see the function comment above for why this has to come
  // BEFORE calling Razorpay, not after.
  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: "PAID" },
    data: { status: "CANCEL_PENDING" },
  });
  if (claimed.count === 0) {
    return { ok: false, reason: "ALREADY_CANCELLED", message: "This booking was just updated — please refresh and try again." };
  }

  const feeBp = opts.feeBpOverride !== undefined ? opts.feeBpOverride : await getRefundGatewayFeeBp();
  const { feePaise, refundPaise } = computeCancellationRefund(order.totalPaise, feeBp);

  // Idempotency anchor for everything downstream — created before the
  // Razorpay call, not after, so a retry always has a row to claim.
  const refund = await prisma.refund.create({
    data: {
      orderId: order.id,
      campaignId: order.campaign.id,
      reason: opts.refundReason || "CUSTOMER_CANCELLATION",
      status: refundPaise > 0 ? "INITIATED" : "NOT_APPLICABLE",
      originalAmountPaise: order.totalPaise,
      deductionPaise: feePaise,
      refundAmountPaise: refundPaise,
      razorpayPaymentId: order.razorpayPaymentId,
      requestedByRole: opts.role,
      requestedByName: opts.requestedByName || null,
      reasonNote: opts.reason || null,
    },
  });

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelReason: opts.reason || null,
      cancelledByRole: opts.role,
      refundInitiatedPaise: refundPaise,
    },
  });

  const voided = await prisma.ticket.updateMany({
    where: { orderId: order.id, status: { not: "VOID" } },
    data: { status: "VOID" },
  });

  // Release the cancelled inventory back onto the phase — guarded the same
  // way every other soldCount decrement in this codebase is (see
  // lib/ticket-phases.ts's reservation-release paths), so it can never go
  // negative. lib/ticket-phases.ts#syncTicketType reactivates a SOLD_OUT
  // phase back to ACTIVE the next time it's synced, if this brings
  // soldCount back under allocation.
  await prisma.ticketPhase.updateMany({
    where: { id: order.ticketPhaseId, soldCount: { gte: order.quantity } },
    data: { soldCount: { decrement: order.quantity } },
  });

  await writeAuditLog({
    actor: opts.actor,
    action: "TICKET_CANCELLED",
    entityType: "Order",
    entityId: order.id,
    campaignId: order.campaign.id,
    before: { status: "PAID" },
    after: { status: "CANCELLED", refundId: refund.id, refundAmountPaise: refundPaise, refundStatus: refund.status },
  });

  let finalStatus: RefundStatus = refund.status as RefundStatus;

  if (refundPaise > 0) {
    if (!order.razorpayPaymentId) {
      // Guarded above (PAYMENT_MISSING) so this should be unreachable at
      // runtime — kept as a hard failure rather than a silent skip so a
      // future change to that guard can't quietly start losing refunds.
      await markRefundFailed(refund.id, "No Razorpay payment id on this order.", null);
      finalStatus = "FAILED";
    } else {
      try {
        const razorpayRefund = await refundPayment({
          paymentId: order.razorpayPaymentId,
          amountPaise: refundPaise,
          notes: { orderId: order.id, refundId: refund.id, cancelledBy: opts.role, reason: opts.reason || "Booking cancelled" },
        });
        await prisma.refund.update({
          where: { id: refund.id },
          data: { status: "PROCESSING", razorpayRefundId: razorpayRefund.id },
        });
        await prisma.order.update({ where: { id: order.id }, data: { razorpayRefundId: razorpayRefund.id } });
        finalStatus = "PROCESSING";
      } catch (err) {
        console.error("[cancelOrder] Razorpay refund failed", err);
        await markRefundFailed(refund.id, err instanceof Error ? err.message : String(err), err);
        finalStatus = "FAILED";
        await writeAuditLog({
          actor: opts.actor,
          action: "REFUND_FAILED",
          entityType: "Refund",
          entityId: refund.id,
          campaignId: order.campaign.id,
          before: { status: "INITIATED" },
          after: { status: "FAILED" },
        });
      }
    }
  }

  if (order.buyerEmail) {
    sendBookingCancelledEmail({
      toEmail: order.buyerEmail,
      buyerName: order.buyerName,
      campaignName: order.campaign.name,
      refundStatus: finalStatus === "REFUNDED" ? "PROCESSING" : finalStatus, // REFUNDED is unreachable here (only the webhook sets it), listed for type completeness
      refundAmountPaise: refundPaise,
    }).catch((err) => console.error("[cancelOrder] Cancellation email failed", err));
  }

  // Same cancellation confirmation over WhatsApp — best-effort and
  // non-blocking (fire-and-forget), so a WhatsApp-side failure can never
  // undo a cancellation that has already been committed above. The refund
  // amount is formatted in rupees with Indian digit grouping; the template
  // itself carries the ₹ symbol (see lib/pinnacle-whatsapp.ts).
  const cancelNumber = opts.skipWhatsApp ? null : normalizeWhatsAppNumber(order.buyerMobile);
  if (cancelNumber) {
    sendPinnacleCancellation({
      toE164: cancelNumber,
      buyerName: order.buyerName,
      bookingId: order.id.slice(-8).toUpperCase(),
      eventName: order.campaign.name,
      refundAmount: (refundPaise / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    }).catch((err) => console.error("[cancelOrder] Cancellation WhatsApp message failed", err));
  }

  return { ok: true, refundId: refund.id, refundStatus: finalStatus, refundAmountPaise: refundPaise, feePaise, ticketsVoided: voided.count };
}

const CANCEL_EVENT_CONCURRENCY = 5;

export type CancelEventResult =
  | {
      ok: true;
      ordersProcessed: number;
      totalRefundedPaise: number;
      failedRefunds: number;
    }
  | { ok: false; reason: "NOT_FOUND" | "ALREADY_CANCELLED"; message: string };

/**
 * Organiser-initiated cancellation of an ENTIRE event — the "Cancel Event"
 * action in the admin Cancel & Reschedule tab
 * (app/api/campaigns/[id]/cancel-event/route.ts). Every currently PAID order
 * is cancelled and refunded IN FULL (feeBpOverride: 0 — no gateway-fee
 * deduction, unlike a customer choosing to cancel their own booking) via the
 * same cancelOrder() every other cancellation path uses, so tickets get
 * voided, inventory releases, and a Refund row is created exactly the same
 * way. bypassCutoff: true because the organiser can cancel at any point, not
 * just more than 24h out.
 *
 * Sends its own dedicated "this event has been cancelled" WhatsApp notice
 * (sendPinnacleEventCancellation) instead of cancelOrder()'s generic
 * per-booking message (skipWhatsApp: true) — a buyer who didn't request
 * anything themselves deserves a message that actually says the event was
 * called off, not a generic "your booking was cancelled".
 *
 * Bounded concurrency, same reasoning as every other bulk-send loop in this
 * codebase (lib/event-feedback.ts's callers): one Razorpay refund call per
 * buyer, an event can have hundreds, sequential would time out and
 * all-at-once would hammer Razorpay/Pinnacle.
 *
 * Marks Campaign.cancelledAt/cancelReason FIRST, before processing any
 * order — so if this route is hit twice concurrently, the second call's
 * ALREADY_CANCELLED check reliably wins the race (same "claim before you
 * act" shape as cancelOrder's own PAID -> CANCEL_PENDING transition).
 * Terminal: there is no "un-cancel" route.
 */
export async function cancelEntireEvent(
  campaignId: string,
  opts: { reason?: string; actor: AuditActorInput; requestedByName?: string | null }
): Promise<CancelEventResult> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true, cancelledAt: true },
  });
  if (!campaign) return { ok: false, reason: "NOT_FOUND", message: "Event not found." };
  if (campaign.cancelledAt) {
    return { ok: false, reason: "ALREADY_CANCELLED", message: "This event has already been cancelled." };
  }

  const claimed = await prisma.campaign.updateMany({
    where: { id: campaignId, cancelledAt: null },
    data: { cancelledAt: new Date(), cancelReason: opts.reason || null },
  });
  if (claimed.count === 0) {
    return { ok: false, reason: "ALREADY_CANCELLED", message: "This event has already been cancelled." };
  }

  const paidOrders = await prisma.order.findMany({
    where: { campaignId, status: "PAID" },
    select: { id: true, buyerName: true, buyerMobile: true },
  });

  // Hoisted out of `campaign` before worker() below — same TS
  // null-narrowing-through-closure gotcha as
  // app/api/campaigns/[id]/reschedule/route.ts (and, earlier this
  // engagement, feedback-form/send/route.ts and messages/route.ts): the
  // `if (!campaign) return ...` guard above doesn't narrow `campaign`
  // inside a nested function's closure, so `campaign.name` in there would
  // still type-check as possibly-null.
  const eventName = campaign.name;

  let ordersProcessed = 0;
  let totalRefundedPaise = 0;
  let failedRefunds = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < paidOrders.length) {
      const order = paidOrders[cursor++];
      const result = await cancelOrder(order.id, {
        role: "SYSTEM",
        reason: opts.reason || "Event cancelled by organiser",
        actor: opts.actor,
        requestedByName: opts.requestedByName,
        refundReason: "EVENT_CANCELLED",
        feeBpOverride: 0,
        bypassCutoff: true,
        skipWhatsApp: true,
      });

      if (!result.ok) {
        failedRefunds++;
        console.error("[cancelEntireEvent] cancelOrder failed", order.id, result.reason, result.message);
        continue;
      }

      ordersProcessed++;
      totalRefundedPaise += result.refundAmountPaise;
      if (result.refundStatus === "FAILED") failedRefunds++;

      const toE164 = normalizeWhatsAppNumber(order.buyerMobile);
      if (toE164) {
        sendPinnacleEventCancellation({
          toE164,
          buyerName: order.buyerName,
          eventName,
          refundAmount: (result.refundAmountPaise / 100).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        }).catch((err) => console.error("[cancelEntireEvent] cancellation WhatsApp failed", order.id, err));
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CANCEL_EVENT_CONCURRENCY, paidOrders.length) || 1 }, worker));

  await writeAuditLog({
    actor: opts.actor,
    action: "EVENT_CANCELLED",
    entityType: "Campaign",
    entityId: campaignId,
    campaignId,
    after: { ordersProcessed, totalRefundedPaise, failedRefunds, reason: opts.reason || null },
  });

  return { ok: true, ordersProcessed, totalRefundedPaise, failedRefunds };
}
