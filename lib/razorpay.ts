import crypto from "crypto";
import Razorpay from "razorpay";

/**
 * Razorpay integration — order creation, payment signature verification
 * (used right after Razorpay Checkout's client-side success callback), and
 * webhook signature verification (the actual source of truth for payment
 * success — see lib/tickets.ts#finalizePaidOrder, which both the verify
 * route and the webhook route call, and which never trusts the frontend
 * redirect alone per this feature's business rules).
 *
 * Verification here is manual HMAC + timingSafeEqual, matching the pattern
 * this codebase already uses for staff/customer session cookies
 * (lib/staff-auth.ts, lib/customer-auth.ts), rather than the SDK's own
 * signature-verification helper — keeps the exact logic visible in this
 * repo instead of behind an SDK version boundary, and constant-time
 * comparison the same way everywhere secrets are compared.
 */

let client: Razorpay | null = null;

function getClient(): Razorpay {
  if (client) return client;
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) {
    throw new Error("RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not configured.");
  }
  client = new Razorpay({ key_id, key_secret });
  return client;
}

export type RazorpayOrderResult = { id: string; amountPaise: number; currency: string; keyId: string };

/** Creates a Razorpay Order for one native ticket checkout.
 *
 *  Takes PAISE, not rupees. It used to take rupees, because before GST every
 *  amount in this app was a whole rupee and the conversion was a harmless
 *  x100. That stopped being true the moment tax entered the picture: GST on a
 *  ₹999 ticket is ₹89.91, so rounding to rupees before calling Razorpay would
 *  charge the customer a different amount than the tax invoice records — a
 *  discrepancy that shows up as a settlement mismatch, not a visible bug.
 *  Order.totalPaise is now the money of record and is passed straight
 *  through. */
export async function createRazorpayOrder(params: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResult> {
  const key_id = process.env.RAZORPAY_KEY_ID;
  if (!key_id) throw new Error("RAZORPAY_KEY_ID is not configured.");

  const amountPaise = Math.round(params.amountPaise);
  const order = await getClient().orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: params.receipt,
    notes: params.notes,
  });

  return { id: order.id, amountPaise, currency: order.currency, keyId: key_id };
}

export type RazorpayRefundResult = { id: string; status: string; amountPaise: number };

/** Requests a refund for a captured payment — partial by design here (see
 *  lib/refunds.ts#cancelOrder): `amountPaise` is whatever the caller already
 *  decided to refund (ticket price minus the platform's gateway-fee
 *  deduction), not necessarily the full original payment. Razorpay accepts
 *  a smaller-than-original amount as a normal partial refund; it does NOT
 *  accept more than what's left refundable on that payment, which surfaces
 *  as a thrown error here (left to the caller — there's nothing sensible to
 *  retry with a different amount automatically). */
export async function refundPayment(params: {
  paymentId: string;
  amountPaise: number;
  notes?: Record<string, string>;
}): Promise<RazorpayRefundResult> {
  const amountPaise = Math.round(params.amountPaise);
  const refund = await getClient().payments.refund(params.paymentId, {
    amount: amountPaise,
    notes: params.notes,
  });
  return { id: refund.id, status: refund.status ?? "processed", amountPaise };
}

/** Verifies the signature Razorpay Checkout hands back to the client on a
 *  successful payment: HMAC-SHA256("<order_id>|<payment_id>", key_secret).
 *  This unlocks an immediate "you're confirmed" response in the UI, but is
 *  deliberately NOT treated as the sole source of truth anywhere in this
 *  app (see lib/tickets.ts) — the webhook settles independently and either
 *  path can finalize the order first, safely, since finalizePaidOrder() is
 *  idempotent. */
export function verifyPaymentSignature(params: { orderId: string; paymentId: string; signature: string }): boolean {
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_secret) return false;
  const expected = crypto.createHmac("sha256", key_secret).update(`${params.orderId}|${params.paymentId}`).digest("hex");
  return timingSafeEqualHex(expected, params.signature);
}

/** Verifies a Razorpay webhook's `x-razorpay-signature` header against the
 *  RAW request body — not the parsed/re-serialized JSON. Razorpay signs
 *  the exact bytes they sent; parsing first and re-stringifying can
 *  produce a different byte sequence (key order, whitespace, number
 *  formatting) and silently break verification for some payloads even
 *  though the data looks identical. Callers must read the body with
 *  `req.text()` before any `req.json()` call. */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return timingSafeEqualHex(expected, signature);
}

function timingSafeEqualHex(expectedHex: string, actualHex: string): boolean {
  try {
    const expected = Buffer.from(expectedHex, "hex");
    const actual = Buffer.from(actualHex, "hex");
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
