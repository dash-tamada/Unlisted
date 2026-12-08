import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

/** Every native ticket order for this event — the in-app view that was
 *  missing entirely until now: an Order only ever showed up on the Event
 *  Registration tab if it happened to be linked to a registration
 *  (Order.eventRegistrationId), and events that sell tickets WITHOUT
 *  requiring registration first had no admin-visible record of a sale at
 *  all beyond the CSV/Excel export. This lists every Order regardless of
 *  whether it's tied to a registration, newest first, so "who bought
 *  this event's 7 sold VVIP tickets" has an actual answer in the UI. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  const [orders, campaign] = await Promise.all([
    prisma.order.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      include: {
        ticketPhase: { include: { ticketType: { select: { name: true } } } },
        tickets: { select: { id: true, status: true } },
      },
    }),
    prisma.campaign.findUnique({ where: { id: params.id }, select: { startDate: true } }),
  ]);

  const withinCancelWindow = !campaign?.startDate || Date.now() < campaign.startDate.getTime() - 24 * 60 * 60 * 1000;

  return NextResponse.json({
    orders: orders.map((o) => ({
      id: o.id,
      buyerName: o.buyerName,
      buyerMobile: o.buyerMobile,
      buyerEmail: o.buyerEmail,
      quantity: o.quantity,
      totalPaise: o.totalPaise,
      status: o.status,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      cancelledAt: o.cancelledAt,
      refundInitiatedPaise: o.refundInitiatedPaise,
      ticketTypeName: o.ticketPhase.ticketType.name,
      ticketPhaseName: o.ticketPhase.name,
      ticketCount: o.tickets.filter((t) => t.status !== "VOID").length,
      couponCode: o.couponCode,
      cancellable: o.status === "PAID" && withinCancelWindow,
    })),
  });
}
