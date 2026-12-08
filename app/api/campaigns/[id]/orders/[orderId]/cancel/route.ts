import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/require-admin";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { cancelOrder } from "@/lib/refunds";

/** Admin-initiated cancellation — e.g. a customer calls in and asks staff
 *  to cancel on their behalf. Same underlying cancelOrder() as the
 *  customer's own self-service cancel button (app/orders/[id]/page.tsx),
 *  just gated on requireAdminSession() instead of a customer session, and
 *  reachable from the campaign's Event Registration tab
 *  (components/admin/EventRegistrationPanel.tsx) wherever a registration
 *  has a linked, still-cancellable paid order. Same 24-hour-before-event
 *  cutoff and gateway-fee deduction apply — there's no admin override for
 *  either, on purpose: the point of moving this into one shared function is
 *  that the rule is enforced exactly once, not once per caller. */
export async function POST(req: NextRequest, { params }: { params: { id: string; orderId: string } }) {
  // Tenant boundary first (GO-01): an org actor may only cancel orders on
  // their own organization's events. requireAdminSession() below is then only
  // used to label the audit trail — it can't widen access past this check.
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const order = await prisma.order.findUnique({ where: { id: params.orderId }, select: { campaignId: true } });
  if (!order || order.campaignId !== params.id) {
    return NextResponse.json({ error: "Booking not found for this event." }, { status: 404 });
  }

  const result = await cancelOrder(params.orderId, {
    role: "ADMIN",
    reason: `Cancelled by admin (${session.user.name || "Admin"})`,
    // lib/audit.ts#writeAuditLog now accepts this "admin-session" actor
    // shape specifically because requireAdminSession()'s broader
    // admin/Event-Partner/mobile-user session doesn't map onto
    // lib/permissions.ts's Actor — this used to be the reason this route
    // couldn't audit-log at all (see the removed comment below this diff).
    actor: { kind: "admin-session", id: session.user.id, name: session.user.name, staffRole: session.staffRole },
    requestedByName: session.user.name || "Admin",
  });
  if (!result.ok) {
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
