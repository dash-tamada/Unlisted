import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import {
  BOOKING_CREATED_BY,
  buildBookingsWhere,
  campaignSourceSelect,
  deriveEventSource,
  eventSourceLabel,
  parsePagination,
} from "@/lib/master-data";

/**
 * Super Admin "Master Data" -> Bookings — every native ticket Order across
 * every event on the platform, Super-Admin-owned and Event-Partner-owned
 * alike (never filtered to one or the other unless the caller explicitly
 * asks via ?eventSource=). Platform-admin only: requirePlatformAdminSession()
 * explicitly rejects an EVENT_PARTNER/PARTNER_ADMIN session, same guard
 * app/api/organizations/route.ts uses for the same reason — an Event
 * Partner has no business seeing every other partner's bookings.
 *
 * See app/api/campaigns/[id]/orders/route.ts for the existing *per-campaign*
 * equivalent of this — that route stays as-is for the campaign detail page;
 * this one is the new cross-campaign report.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildBookingsWhere(searchParams);
  const { page, pageSize, skip, take } = parsePagination(searchParams);

  const [orders, total, sumAgg] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        campaign: { select: campaignSourceSelect() },
        ticketPhase: { include: { ticketType: { select: { name: true } } } },
      },
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where, _sum: { totalPaise: true } }),
  ]);

  return NextResponse.json({
    bookings: orders.map((o) => {
      const source = deriveEventSource(o.campaign);
      return {
        id: o.id,
        eventId: o.campaign.id,
        eventName: o.campaign.name,
        eventCode: o.campaign.code,
        eventSource: source,
        eventSourceLabel: eventSourceLabel(source),
        buyerName: o.buyerName,
        buyerMobile: o.buyerMobile,
        buyerEmail: o.buyerEmail,
        ticketTypeName: o.ticketPhase.ticketType.name,
        quantity: o.quantity,
        totalPaise: o.totalPaise,
        status: o.status,
        createdAt: o.createdAt,
        paidAt: o.paidAt,
        cancelledAt: o.cancelledAt,
        createdBy: BOOKING_CREATED_BY,
      };
    }),
    total,
    page,
    pageSize,
    totalPaise: sumAgg._sum.totalPaise ?? 0,
  });
}
