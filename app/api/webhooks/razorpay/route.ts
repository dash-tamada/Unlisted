import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { finalizePaidOrder, markOrderFailed, markOrderRefunded } from "@/lib/tickets";
import { sendRefundCompletedEmail } from "@/lib/brevo";

// Needs Node's `crypto` module (via lib/razorpay.ts) — same reasoning as
// the staff/customer session cookies elsewhere in this codebase.
export const runtime = "nodejs";
// Every delivery must be independently verified/processed — never cached
// or statically evaluated.
export const dynamic = "force-dynamic";

type RazorpayWebhookPayload = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; error_description?: string } };
    order?: { entity?: { id?: string } };
    refund?: { entity?: { id?: string; payment_id?: string } };
  };
};

/**
 * Razorpay webhook — the authoritative source of truth for payment
 * success in this app (spec rule #12: verified via the backend/payment
 * provider response/webhook, never the frontend redirect alone). Register
 * this exact URL in the Razorpay Dashboard (Settings > Webhooks):
 *
 *   https://getout.live/api/webhooks/razorpay
 *
 * with the same secret value stored in RAZORPAY_WEBHOOK_SECRET here, and
 * at minimum these events enabled: payment.captured, payment.failed,
 * order.paid, refund.created, refund.processed, refund.failed.
 *
 * Idempotency: every handler below calls into lib/tickets.ts functions
 * that only ever transition an Order out of PENDING/PAYMENT_INITIATED (or
 * out of PAID, for refunds) via a conditional updateMany — a duplicate
 * delivery of the same event (Razorpay's own docs say to expect these)
 * finds the Order already past that state and does nothing, so tickets
 * are never issued twice and a refund is never applied twice.
 */
export async function POST(req: NextRequest) {
  // Signature verification MUST happen against the raw, unparsed body —
  // reading it any other way (e.g. calling req.json() first) risks a byte
  // sequence that no longer matches what Razorpay actually signed.
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature");

  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let payload: RazorpayWebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    switch (payload.event) {
      case "payment.captured":
      case "order.paid": {
        const payment = payload.payload?.payment?.entity;
        const razorpayOrderId = payment?.order_id ?? payload.payload?.order?.entity?.id;
        const razorpayPaymentId = payment?.id;
        if (razorpayOrderId && razorpayPaymentId) {
          const order = await prisma.order.findUnique({ where: { razorpayOrderId } });
          if (order) {
            // R2-08: the one invariant that makes ticket issue independent
            // of anything going wrong upstream — Razorpay's Orders API
            // normally enforces the amount itself, so this is
            // defense-in-depth, not the primary guard. `payment.amount` is
            // only present on payment.captured, not order.paid, so a
            // missing value here is expected for that event and isn't
            // treated as a mismatch.
            if (typeof payment?.amount === "number" && payment.amount !== order.totalPaise) {
              console.error(
                `[webhook] Razorpay payment ${razorpayPaymentId} for order ${order.id} captured ${payment.amount} paise, expected ${order.totalPaise} — leaving order unfinalized for manual review.`
              );
              break;
            }
            await finalizePaidOrder(order.id, { razorpayPaymentId });
          }
        }
        break;
      }

      case "payment.failed": {
        const payment = payload.payload?.payment?.entity;
        if (payment?.order_id) {
          const order = await prisma.order.findUnique({ where: { razorpayOrderId: payment.order_id } });
          if (order) await markOrderFailed(order.id, payment.error_description || "Payment failed");
        }
        break;
      }

      case "refund.processed": {
        const refundEntity = payload.payload?.refund?.entity;
        const razorpayRefundId = refundEntity?.id;
        const paymentId = refundEntity?.payment_id;

        // Preferred path: this refund was initiated through our own
        // cancellation flow (lib/refunds.ts#cancelOrder or, later, the
        // Retry Refund action) and has a Refund row waiting to be
        // confirmed. Matched by razorpayRefundId, not payment_id — one
        // payment can have more than one refund attempt (a FAILED
        // attempt retried), so payment_id alone isn't unique enough.
        //
        // Deliberately does NOT touch Order.status here — Order.status
        // is already CANCELLED (set synchronously by cancelOrder()) and
        // stays that way; "was the money actually returned" now lives
        // entirely on the Refund row's own status, not conflated into
        // Order.status the way the old REFUNDED order status was.
        const refund = razorpayRefundId ? await prisma.refund.findFirst({ where: { razorpayRefundId } }) : null;
        if (refund) {
          const claimed = await prisma.refund.updateMany({
            where: { id: refund.id, status: { in: ["INITIATED", "PROCESSING"] } },
            data: { status: "REFUNDED", processedAt: new Date() },
          });
          if (claimed.count > 0) {
            const order = await prisma.order.findUnique({
              where: { id: refund.orderId },
              select: { buyerEmail: true, buyerName: true, campaign: { select: { name: true } } },
            });
            if (order?.buyerEmail) {
              sendRefundCompletedEmail({
                toEmail: order.buyerEmail,
                buyerName: order.buyerName,
                campaignName: order.campaign.name,
                refundAmountPaise: refund.refundAmountPaise,
              }).catch((err) => console.error("[webhook] Refund-completed email failed", err));
            }
          }
          break;
        }

        // Fallback: no Refund row tracks this razorpayRefundId — the
        // refund wasn't initiated through this app's cancellation flow at
        // all (e.g. an admin processing a refund directly in the Razorpay
        // Dashboard). Existing behavior, unchanged, for that case only.
        if (paymentId) {
          const order = await prisma.order.findFirst({ where: { razorpayPaymentId: paymentId } });
          if (order) await markOrderRefunded(order.id);
        }
        break;
      }

      case "refund.failed": {
        const razorpayRefundId = payload.payload?.refund?.entity?.id;
        if (razorpayRefundId) {
          const refund = await prisma.refund.findFirst({ where: { razorpayRefundId } });
          if (refund) {
            await prisma.refund.updateMany({
              where: { id: refund.id, status: { in: ["INITIATED", "PROCESSING"] } },
              data: {
                status: "FAILED",
                failureReason: "Razorpay reported this refund as failed (refund.failed webhook).",
                attemptedAt: new Date(),
              },
            });
          }
        }
        // No Refund row match (an out-of-band Dashboard refund failing) —
        // nothing in this app tracked it succeeding in the first place,
        // so there's nothing to flip back; acknowledged only.
        break;
      }

      case "refund.created":
        // Just means a refund was *initiated* on Razorpay's side — our own
        // Refund row already reflects that (set to PROCESSING the moment
        // cancelOrder()'s own API call succeeds); settles via
        // refund.processed above. Acknowledged, no state change.
        break;

      default:
        // Unrecognized/irrelevant event types are acknowledged, not
        // errored, so Razorpay doesn't keep retrying something we simply
        // don't act on.
        break;
    }
  } catch (err) {
    // A genuine processing error (e.g. a transient DB hiccup) returns a
    // non-200 so Razorpay's own retry schedule gives it another chance —
    // safe to retry because every handler above is idempotent.
    console.error("Razorpay webhook processing error:", err);
    return NextResponse.json({ error: "Processing error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
