import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";
import { cancelOrder } from "@/lib/refunds";
import { normalizeMobileKey } from "@/lib/coupon-math";

/**
 * Buyer's Accept / Decline response to a pending event reschedule — reached
 * from the "View & Respond" button in the event_rescheduled WhatsApp message
 * (see lib/pinnacle-whatsapp.ts#sendPinnacleEventRescheduled), which lands
 * on this order's own ticket page (app/orders/[id]/page.tsx).
 *
 * ACCEPT needs no login — same "unguessable id is the access control" model
 * as viewing the order itself (GET /api/public/orders/[id]): it doesn't move
 * money, it just records that the buyer is still coming.
 *
 * DECLINE moves real money (a full refund, no gateway-fee deduction — the
 * event changed, not the buyer's mind), so it requires the same "signed in
 * AND actually the buyer on this order" bar as the existing self-service
 * Cancel Booking (POST /api/public/orders/[id]/cancel) — see that route's
 * own comment for why an unguessable link alone isn't enough once money is
 * involved.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== "ACCEPT" && action !== "DECLINE") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // R2-14: accepts either the legacy primary-key id or the publicToken.
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
    select: {
      id: true,
      status: true,
      customerId: true,
      buyerMobile: true,
      buyerName: true,
      rescheduleId: true,
      rescheduleDecision: true,
      campaign: {
        select: { reschedules: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } },
      },
    },
  });
  if (!order) return NextResponse.json({ error: "Booking not found." }, { status: 404 });

  const latestRescheduleId = order.campaign.reschedules[0]?.id ?? null;
  if (!latestRescheduleId || order.rescheduleId !== latestRescheduleId) {
    return NextResponse.json({ error: "There's no reschedule awaiting your response." }, { status: 409 });
  }
  if (order.rescheduleDecision) {
    return NextResponse.json({ error: "You've already responded to this reschedule." }, { status: 409 });
  }
  if (order.status !== "PAID") {
    return NextResponse.json({ error: "This booking is no longer active." }, { status: 409 });
  }

  if (action === "ACCEPT") {
    await prisma.order.update({
      where: { id: order.id },
      data: { rescheduleDecision: "ACCEPTED", rescheduleDecidedAt: new Date() },
    });
    return NextResponse.json({ ok: true, decision: "ACCEPTED" });
  }

  // DECLINE — needs a signed-in owner, same bar as /cancel.
  const customer = await getCustomerSession(req);
  if (!customer) {
    return NextResponse.json({ error: "Please sign in to request a refund." }, { status: 401 });
  }
  const owns =
    order.customerId === customer.id ||
    (!!customer.mobile && !!order.buyerMobile && normalizeMobileKey(order.buyerMobile) === normalizeMobileKey(customer.mobile));
  if (!owns) {
    return NextResponse.json({ error: "This booking doesn't belong to your account." }, { status: 403 });
  }

  const result = await cancelOrder(order.id, {
    role: "CUSTOMER",
    reason: "Declined rescheduled event",
    actor: { kind: "customer", id: customer.id, mobile: customer.mobile },
    requestedByName: customer.name || null,
    refundReason: "EVENT_POSTPONED_CUSTOMER_REFUND",
    feeBpOverride: 0,
    bypassCutoff: true,
  });
  if (!result.ok) {
    const status = result.reason === "NOT_FOUND" ? 404 : 409;
    return NextResponse.json({ error: result.message, reason: result.reason }, { status });
  }

  // cancelOrder() doesn't know about reschedule bookkeeping — recorded here
  // so the admin tab's accepted/declined/pending tally stays accurate even
  // though the order itself is now CANCELLED.
  await prisma.order.update({
    where: { id: order.id },
    data: { rescheduleDecision: "DECLINED", rescheduleDecidedAt: new Date() },
  });

  return NextResponse.json({
    ok: true,
    decision: "DECLINED",
    refundId: result.refundId,
    refundStatus: result.refundStatus,
    refundAmountPaise: result.refundAmountPaise,
  });
}
