import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { refundPayment } from "@/lib/razorpay";
import { writeAuditLog } from "@/lib/audit";

/**
 * Retry Refund — spec section 26: "Provide authorized Super Admin with
 * Retry Refund. Prevent accidental duplicate refunds." Super-Admin-only
 * (requirePlatformAdminSession(), same guard as the Master Data module and
 * app/api/organizations/route.ts) — an Event Partner cannot retry refunds
 * even for their own events, per the spec's exact wording.
 *
 * Idempotency: the FAILED -> PROCESSING claim below is the same atomic
 * conditional-updateMany pattern used everywhere else in this codebase for
 * exactly-once transitions (lib/tickets.ts, lib/refunds.ts) — only a
 * Refund row that is genuinely still FAILED can ever be retried, so a
 * double-click or two admins clicking at once can't both call Razorpay for
 * the same refund.
 */
export async function POST(_req: NextRequest, { params }: { params: { refundId: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const refund = await prisma.refund.findUnique({ where: { id: params.refundId } });
  if (!refund) return NextResponse.json({ error: "Refund not found." }, { status: 404 });

  if (refund.status !== "FAILED") {
    return NextResponse.json({ error: "Only a failed refund can be retried." }, { status: 409 });
  }
  if (!refund.razorpayPaymentId) {
    return NextResponse.json({ error: "No payment record on this refund — contact support." }, { status: 409 });
  }

  const claimed = await prisma.refund.updateMany({
    where: { id: refund.id, status: "FAILED" },
    data: { status: "PROCESSING" },
  });
  if (claimed.count === 0) {
    return NextResponse.json({ error: "This refund was just updated — please refresh and try again." }, { status: 409 });
  }

  try {
    const razorpayRefund = await refundPayment({
      paymentId: refund.razorpayPaymentId,
      amountPaise: refund.refundAmountPaise,
      notes: { refundId: refund.id, orderId: refund.orderId, retriedBy: session.user.name || "Admin" },
    });

    await prisma.refund.update({
      where: { id: refund.id },
      data: { razorpayRefundId: razorpayRefund.id, failureReason: null },
    });
    await prisma.order.update({ where: { id: refund.orderId }, data: { razorpayRefundId: razorpayRefund.id } });

    await writeAuditLog({
      actor: { kind: "admin-session", id: session.user.id, name: session.user.name, staffRole: session.staffRole },
      action: "REFUND_RETRIED",
      entityType: "Refund",
      entityId: refund.id,
      campaignId: refund.campaignId,
      before: { status: "FAILED" },
      after: { status: "PROCESSING" },
    });

    return NextResponse.json({ success: true, status: "PROCESSING" });
  } catch (err) {
    console.error("[refund retry] Razorpay refund failed", err);
    const message = err instanceof Error ? err.message : String(err);
    await prisma.refund.update({
      where: { id: refund.id },
      data: {
        status: "FAILED",
        failureReason: message,
        failureGatewayError: { message },
        attemptedAt: new Date(),
      },
    });
    return NextResponse.json(
      { error: "Retry failed — Razorpay rejected the refund request. Check the failure reason and try again later." },
      { status: 502 }
    );
  }
}
