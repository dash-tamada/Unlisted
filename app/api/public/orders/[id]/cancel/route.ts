import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";
import { cancelOrder } from "@/lib/refunds";
import { normalizeMobileKey } from "@/lib/coupon-math";

/** Customer self-service cancellation, from the ticket-view page
 *  (app/orders/[id]/page.tsx). Unlike GET /api/public/orders/[id] — which
 *  is deliberately reachable with just the order's unguessable cuid, same
 *  as the ticket QR route — this one moves real money, so it requires the
 *  requester to actually be signed in AND be the buyer on this exact
 *  order. Someone who merely has the link (a forwarded screenshot, a
 *  shared SMS) can view the ticket but can't cancel someone else's paid
 *  booking. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const customer = await getCustomerSession(req);
  if (!customer) {
    return NextResponse.json({ error: "Please sign in to cancel this booking." }, { status: 401 });
  }

  // R2-14: accepts either the legacy primary-key id or the publicToken.
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
    select: { id: true, customerId: true, buyerMobile: true },
  });
  if (!order) return NextResponse.json({ error: "Booking not found." }, { status: 404 });

  // The mobile match only counts for a phone account — otherwise two
  // email-only accounts (both null mobile) plus an order with a null
  // buyerMobile would false-positive as ownership. R2-12: compared by
  // last-10-digit subscriber number, not exact string, so an
  // unnormalized legacy buyerMobile doesn't fail-closed against a real
  // owner (see the bookings route's matching fix for why that gap exists).
  const owns =
    order.customerId === customer.id ||
    (!!customer.mobile && !!order.buyerMobile && normalizeMobileKey(order.buyerMobile) === normalizeMobileKey(customer.mobile));
  if (!owns) {
    return NextResponse.json({ error: "This booking doesn't belong to your account." }, { status: 403 });
  }

  const result = await cancelOrder(order.id, {
    role: "CUSTOMER",
    reason: "Cancelled by customer",
    actor: { kind: "customer", id: customer.id, mobile: customer.mobile },
    requestedByName: customer.name || null,
  });
  if (!result.ok) {
    // REFUND_FAILED is no longer a possible reason here — a Razorpay
    // hiccup no longer fails the cancellation itself, it just leaves the
    // linked Refund row FAILED for retry (see lib/refunds.ts#cancelOrder's
    // doc comment). Every remaining reason is either "not found" or a
    // conflict with the booking's current state.
    const status = result.reason === "NOT_FOUND" ? 404 : 409;
    return NextResponse.json({ error: result.message, reason: result.reason }, { status });
  }

  return NextResponse.json({
    success: true,
    refundId: result.refundId,
    refundStatus: result.refundStatus,
    refundAmountPaise: result.refundAmountPaise,
    feePaise: result.feePaise,
  });
}
