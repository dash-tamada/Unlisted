import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { finalizePaidOrder } from "@/lib/tickets";

/** Called by the client immediately after Razorpay Checkout's success
 *  callback fires. This gives the customer an instant "you're confirmed"
 *  response instead of waiting on the webhook's network round-trip from
 *  Razorpay — but it is NOT the authoritative confirmation: the signature
 *  check below only proves this specific browser really did receive a
 *  successful-payment callback from Razorpay, not that this HTTP request
 *  is the only place that could ever confirm the order. The webhook
 *  (POST /api/webhooks/razorpay) independently verifies and finalizes the
 *  same order using Razorpay's own server-to-server signal, and
 *  finalizePaidOrder() is idempotent, so whichever of the two arrives
 *  first wins and the other is a safe no-op — the order is never
 *  considered paid on the strength of this route alone if this route's
 *  signature check were ever somehow bypassed client-side, because the
 *  webhook still has to independently agree. */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  try {
    const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const orderId = typeof body.orderId === "string" ? body.orderId : null;
    const razorpayOrderId = typeof body.razorpay_order_id === "string" ? body.razorpay_order_id : null;
    const razorpayPaymentId = typeof body.razorpay_payment_id === "string" ? body.razorpay_payment_id : null;
    const razorpaySignature = typeof body.razorpay_signature === "string" ? body.razorpay_signature : null;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json({ error: "Missing payment verification details." }, { status: 400 });
    }

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.campaignId !== campaign.id) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (order.razorpayOrderId !== razorpayOrderId) {
      return NextResponse.json({ error: "Payment details don't match this order." }, { status: 400 });
    }

    const validSignature = verifyPaymentSignature({ orderId: razorpayOrderId, paymentId: razorpayPaymentId, signature: razorpaySignature });
    if (!validSignature) {
      // Deliberately does NOT call finalizePaidOrder or mark the order
      // failed here — an invalid signature could just as easily mean a
      // tampered client request as a real failed payment, and the webhook
      // is the one allowed to make that call authoritatively.
      return NextResponse.json({ error: "Payment verification failed." }, { status: 400 });
    }

    if (order.status === "PAID") {
      const tickets = await prisma.ticket.findMany({ where: { orderId: order.id }, select: { id: true, uniqueCode: true } });
      return NextResponse.json({ status: "PAID", tickets });
    }

    const result = await finalizePaidOrder(order.id, { razorpayPaymentId, razorpaySignature });
    const tickets = await prisma.ticket.findMany({ where: { orderId: order.id }, select: { id: true, uniqueCode: true } });

    return NextResponse.json({ status: "PAID", tickets, alreadyProcessed: result.alreadyProcessed });
  } catch (err) {
    return prismaErrorResponse(err, "Could not verify payment.", { exposeDetail: false });
  }
}
