import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { cancelEntireEvent } from "@/lib/refunds";

/** Current cancellation state for the admin Cancel & Reschedule tab — a
 *  live summary (not just what the POST below returned in the browser's own
 *  state) so reloading the tab after cancelling still shows the same
 *  numbers. Refund rows with reason "EVENT_CANCELLED" are the source of
 *  truth for what actually got refunded, same "Refund is the real ledger"
 *  convention as everywhere else in lib/refunds.ts. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { cancelledAt: true, cancelReason: true },
  });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  if (!campaign.cancelledAt) {
    return NextResponse.json({ cancelled: false });
  }

  const refunds = await prisma.refund.findMany({
    where: { campaignId: params.id, reason: "EVENT_CANCELLED" },
    select: { refundAmountPaise: true, status: true },
  });
  const totalRefundedPaise = refunds.reduce((sum, r) => sum + r.refundAmountPaise, 0);
  const failedRefunds = refunds.filter((r) => r.status === "FAILED").length;

  return NextResponse.json({
    cancelled: true,
    cancelledAt: campaign.cancelledAt,
    cancelReason: campaign.cancelReason,
    ordersRefunded: refunds.length,
    totalRefundedPaise,
    failedRefunds,
  });
}

/** Cancels this event entirely — every currently PAID order gets a full
 *  refund (no gateway-fee deduction) and a dedicated WhatsApp notice; see
 *  lib/refunds.ts#cancelEntireEvent for the whole flow. Terminal: there is
 *  no "un-cancel" action once this succeeds. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || undefined : undefined;
  const requestedByName = auth.actor.kind === "platform-admin" ? (auth.actor.name ?? null) : auth.actor.staffUser.name;

  const result = await cancelEntireEvent(params.id, { reason, actor: auth.actor, requestedByName });
  if (!result.ok) {
    const status = result.reason === "NOT_FOUND" ? 404 : 409;
    return NextResponse.json({ error: result.message, reason: result.reason }, { status });
  }

  return NextResponse.json({
    ok: true,
    ordersProcessed: result.ordersProcessed,
    totalRefundedPaise: result.totalRefundedPaise,
    failedRefunds: result.failedRefunds,
  });
}
