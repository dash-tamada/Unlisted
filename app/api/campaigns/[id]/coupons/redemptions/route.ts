import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/**
 * Coupon redemption history — who used which coupon, when, on what order,
 * for how much, and whether it converted.
 *
 * Gated behind VIEW_ORDERS rather than MANAGE_TICKET_PHASES: this exposes
 * buyer names, mobile numbers and order values, which is order-visibility
 * data, not pricing configuration. Someone allowed to configure a coupon is
 * not automatically allowed to read the customer list.
 *
 * RELEASED rows are included by default and clearly labelled rather than
 * hidden. "This coupon was applied 40 times but only 12 people paid" is a
 * genuinely useful signal about a checkout that isn't converting, and
 * quietly filtering those rows out would make the history look like the
 * coupon is performing better than it is.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  try {
    const couponId = req.nextUrl.searchParams.get("couponId");
    const status = req.nextUrl.searchParams.get("status");
    const take = Math.min(500, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 200)));

    const redemptions = await prisma.couponRedemption.findMany({
      where: {
        campaignId: params.id,
        ...(couponId ? { couponId } : {}),
        ...(status && ["RESERVED", "REDEEMED", "RELEASED"].includes(status) ? { status } : {}),
      },
      orderBy: { reservedAt: "desc" },
      take,
      include: {
        coupon: { select: { code: true, discountType: true } },
        // The order's own status is joined in so a refunded purchase is
        // visible as such. The redemption itself deliberately stays REDEEMED
        // after a refund (see releaseCouponClaim's comment) — without this
        // join, a refunded order would be indistinguishable from a good one
        // in the history.
        order: {
          select: {
            id: true,
            status: true,
            quantity: true,
            totalPaise: true,
            invoiceNumber: true,
            paidAt: true,
            ticketPhase: { select: { name: true, ticketType: { select: { name: true } } } },
          },
        },
      },
    });

    const totals = await prisma.couponRedemption.aggregate({
      where: { campaignId: params.id, ...(couponId ? { couponId } : {}), status: "REDEEMED" },
      _count: { _all: true },
      _sum: { discountPaise: true, orderTotalPaise: true },
    });

    return NextResponse.json({
      redemptions: redemptions.map((r) => ({
        id: r.id,
        couponId: r.couponId,
        couponCode: r.couponCode,
        buyerName: r.buyerName,
        buyerMobile: r.buyerMobile,
        buyerEmail: r.buyerEmail,
        discountPaise: r.discountPaise,
        orderGrossPaise: r.orderGrossPaise,
        orderTotalPaise: r.orderTotalPaise,
        status: r.status,
        reservedAt: r.reservedAt,
        redeemedAt: r.redeemedAt,
        releasedAt: r.releasedAt,
        releaseReason: r.releaseReason,
        order: r.order
          ? {
              id: r.order.id,
              status: r.order.status,
              quantity: r.order.quantity,
              totalPaise: r.order.totalPaise,
              invoiceNumber: r.order.invoiceNumber,
              paidAt: r.order.paidAt,
              ticketTypeName: r.order.ticketPhase.ticketType.name,
              phaseName: r.order.ticketPhase.name,
            }
          : null,
      })),
      summary: {
        redeemedCount: totals._count._all,
        totalDiscountGivenPaise: totals._sum.discountPaise ?? 0,
        totalRevenueAfterDiscountPaise: totals._sum.orderTotalPaise ?? 0,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load coupon redemption history.");
  }
}
