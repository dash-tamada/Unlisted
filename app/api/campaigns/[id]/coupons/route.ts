import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { parseCouponBody, validTicketPhaseIds, validTicketTypeIds } from "@/lib/coupon-admin";

/**
 * Discount coupons for one campaign. Gated behind MANAGE_TICKET_PHASES for
 * the same reason GST settings are: a coupon changes what a ticket costs, so
 * the people trusted with pricing are exactly the people who should manage it.
 */

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const coupons = await prisma.coupon.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      include: {
        ticketTypes: { select: { ticketTypeId: true } },
        phases: { select: { ticketPhaseId: true } },
        createdByStaff: { select: { name: true } },
      },
    });

    // Redemption counts split by state. Coupon.redeemedCount is COMMITTED
    // usage (reserved + redeemed) and is what the limit is enforced against —
    // but an admin reading a list wants to know how many actually converted
    // versus how many are sitting in an abandoned checkout, so both are
    // reported rather than just the counter.
    const grouped = await prisma.couponRedemption.groupBy({
      by: ["couponId", "status"],
      where: { campaignId: params.id },
      _count: { _all: true },
      _sum: { discountPaise: true },
    });

    const stats = new Map<string, { reserved: number; redeemed: number; released: number; discountGivenPaise: number }>();
    for (const row of grouped) {
      const entry = stats.get(row.couponId) ?? { reserved: 0, redeemed: 0, released: 0, discountGivenPaise: 0 };
      const count = row._count._all;
      if (row.status === "RESERVED") entry.reserved += count;
      if (row.status === "REDEEMED") {
        entry.redeemed += count;
        // Only actually-redeemed rows count towards "discount given" — money
        // discounted on an order that was never paid was never given away.
        entry.discountGivenPaise += row._sum.discountPaise ?? 0;
      }
      if (row.status === "RELEASED") entry.released += count;
      stats.set(row.couponId, entry);
    }

    return NextResponse.json({
      coupons: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        description: c.description,
        discountType: c.discountType,
        percentBp: c.percentBp,
        flatPaise: c.flatPaise,
        maxDiscountPaise: c.maxDiscountPaise,
        minOrderPaise: c.minOrderPaise,
        totalRedemptionLimit: c.totalRedemptionLimit,
        perCustomerLimit: c.perCustomerLimit,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        active: c.active,
        redeemedCount: c.redeemedCount,
        remaining: c.totalRedemptionLimit != null ? Math.max(0, c.totalRedemptionLimit - c.redeemedCount) : null,
        ticketTypeIds: c.ticketTypes.map((t) => t.ticketTypeId),
        ticketPhaseIds: c.phases.map((p) => p.ticketPhaseId),
        createdByName: c.createdByStaff?.name ?? null,
        createdAt: c.createdAt,
        stats: stats.get(c.id) ?? { reserved: 0, redeemed: 0, released: 0, discountGivenPaise: 0 },
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load coupons.");
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const parsed = parseCouponBody(body, { partial: false });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    // Destructured rather than spread wholesale so the type-checker can see
    // that the two required columns are present — parseCouponBody guarantees
    // it for a non-partial parse, but only this shape proves it.
    const { code, discountType, ...optionalFields } = parsed.data;
    if (!code || !discountType) {
      return NextResponse.json({ error: "Coupon code and discount type are required." }, { status: 400 });
    }

    const existing = await prisma.coupon.findUnique({
      where: { campaignId_code: { campaignId: params.id, code } },
      select: { id: true },
    });
    if (existing) return NextResponse.json({ error: "A coupon with that code already exists for this event." }, { status: 409 });

    const typeIds = await validTicketTypeIds(params.id, parsed.ticketTypeIds);
    const phaseIds = await validTicketPhaseIds(params.id, parsed.ticketPhaseIds);

    const coupon = await prisma.coupon.create({
      data: {
        ...optionalFields,
        code,
        discountType,
        campaignId: params.id,
        createdByStaffId: auth.actor.kind === "staff" ? auth.actor.staffUser.id : null,
        ticketTypes: { create: typeIds.map((ticketTypeId) => ({ ticketTypeId })) },
        phases: { create: phaseIds.map((ticketPhaseId) => ({ ticketPhaseId })) },
      },
    });

    await writeAuditLog({
      actor: auth.actor,
      action: "COUPON_CREATED",
      entityType: "Coupon",
      entityId: coupon.id,
      campaignId: params.id,
      after: {
        code: coupon.code,
        discountType: coupon.discountType,
        percentBp: coupon.percentBp,
        flatPaise: coupon.flatPaise,
        totalRedemptionLimit: coupon.totalRedemptionLimit,
        perCustomerLimit: coupon.perCustomerLimit,
      },
    });

    return NextResponse.json({ coupon }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not create the coupon.");
  }
}
