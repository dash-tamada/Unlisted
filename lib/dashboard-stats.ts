import { prisma } from "@/lib/prisma";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";
import { APPROVAL_STATUSES } from "@/lib/permissions";
// Every campaign query below counts EVENTS, so each one excludes standalone
// On Ground Activities (Campaign rows that are not events).
import { EVENTS_ONLY } from "@/lib/activity-scope";

// Shared dashboard data layer. The numbers were previously computed only inside
// GET /api/dashboard/stats and fetched by the client on mount (a render-then-
// fetch waterfall). Extracted here so the dashboard Server Component can fetch
// them during SSR — data ships in the initial HTML, no second round trip — while
// the API route stays for any other caller.

const TICKETING_WINDOW_DAYS = 30;

type RecentCampaign = Awaited<ReturnType<typeof prisma.campaign.findMany>>[number] & {
  _count: { participants: number };
};

export type PlatformStats = {
  scope?: "platform";
  totalCampaigns: number;
  liveCampaigns: number;
  draftCampaigns: number;
  totalParticipants: number;
  totalAttempts: number;
  eventPartners?: {
    totalPartners: number;
    activePartners: number;
    pendingApprovals: number;
    liveEvents: number;
    totalEvents: number;
    ticketRevenue: number;
  };
  recentCampaigns: {
    id: string;
    name: string;
    status: "DRAFT" | "LIVE";
    createdAt: string;
    participantCount: number;
  }[];
  ticketing?: {
    windowDays: number;
    visitors: number;
    checkoutStarted: number;
    successfulOrders: number;
    abandoned: number;
    checkins: number;
    revenue: number;
    topTrafficSources: { source: string; medium: string; sessions: number }[];
    dailySales: { date: string; revenue: number }[];
  };
};

export type PartnerStats = {
  scope: "partner";
  totals: {
    totalEvents: number;
    liveEvents: number;
    upcomingEvents: number;
    completedEvents: number;
    draftEvents: number;
    pendingApprovalEvents: number;
    totalTicketsSold: number;
    totalAttendees: number;
    totalRevenue: number;
  };
  sales: { today: number; thisWeek: number; thisMonth: number };
  revenue: { gross: number; discounts: number; taxes: number; net: number };
  // Event Partner Analytics — this org's own first-party visitor/checkout
  // funnel, scoped to only ITS campaigns (same AnalyticsSession/
  // AnalyticsEvent tables the platform-wide dashboard and the per-campaign
  // Analytics tab already read, just filtered to organizationId here). This
  // is separate from, and does not require, the partner's own Meta Pixel
  // (Organization.metaPixelId) — that reports to their own Meta Ads/Events
  // Manager account outside this app; this is what shows up in-app.
  // Undefined (not just empty) when canViewAnalytics is false, same gating
  // as `sales`/`revenue` above.
  ticketing?: {
    windowDays: number;
    visitors: number;
    checkoutStarted: number;
    successfulOrders: number;
    abandoned: number;
    topTrafficSources: { source: string; medium: string; sessions: number }[];
  };
  recentEvents: {
    id: string;
    name: string;
    date: string | null;
    status: "DRAFT" | "LIVE";
    approvalStatus: string;
    approvalRemarks: string | null;
    ticketsSold: number;
    revenue: number;
  }[];
};

/** Org-scoped dashboard for an Event Partner/Partner Admin — spec section 3.
 *  Every query filters on organizationId (the tenant boundary). */
export async function getPartnerDashboardStats(organizationId: string, canViewAnalytics: boolean): Promise<PartnerStats> {
  const now = new Date();
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalEvents,
    liveEvents,
    draftEvents,
    upcomingEvents,
    completedEvents,
    pendingApprovalEvents,
    ticketsSoldAgg,
    attendeesCount,
    revenueAllTime,
    revenueToday,
    revenueWeek,
    revenueMonth,
    recent,
  ] = await Promise.all([
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId, status: "LIVE" } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId, status: "DRAFT" } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId, status: "LIVE", startDate: { gt: now } } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId, status: "LIVE", OR: [{ endDate: { lt: now } }, { endDate: null, startDate: { lt: now } }] } }),
    prisma.campaign.count({
      where: { ...EVENTS_ONLY, organizationId, approvalStatus: { in: [APPROVAL_STATUSES.PENDING_APPROVAL, APPROVAL_STATUSES.CHANGES_REQUESTED, APPROVAL_STATUSES.PENDING_REAPPROVAL] } },
    }),
    prisma.ticket.count({ where: { campaign: { organizationId }, status: { in: ["VALID", "CHECKED_IN"] } } }),
    prisma.ticket.count({ where: { campaign: { organizationId }, status: "CHECKED_IN" } }),
    prisma.order.aggregate({
      where: { campaign: { organizationId }, status: "PAID" },
      _sum: { totalPaise: true, grossListedPaise: true, discountPaise: true, cgstAmountPaise: true, sgstAmountPaise: true },
      _count: true,
    }),
    prisma.order.aggregate({ where: { campaign: { organizationId }, status: "PAID", paidAt: { gte: todayStart } }, _sum: { totalPaise: true }, _count: true }),
    prisma.order.aggregate({ where: { campaign: { organizationId }, status: "PAID", paidAt: { gte: weekStart } }, _sum: { totalPaise: true }, _count: true }),
    prisma.order.aggregate({ where: { campaign: { organizationId }, status: "PAID", paidAt: { gte: monthStart } }, _sum: { totalPaise: true }, _count: true }),
    prisma.campaign.findMany({
      where: { ...EVENTS_ONLY, organizationId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { _count: { select: { tickets: true } } },
    }),
  ]);

  // GO-14: one grouped query for all recent campaigns' revenue instead of an
  // aggregate per campaign inside .map. Only run it when analytics are visible.
  const revenueByCampaign = new Map<string, number>();
  if (canViewAnalytics && recent.length > 0) {
    const grouped = await prisma.order.groupBy({
      by: ["campaignId"],
      where: { campaignId: { in: recent.map((c) => c.id) }, status: "PAID" },
      _sum: { totalPaise: true },
    });
    for (const g of grouped) revenueByCampaign.set(g.campaignId, g._sum.totalPaise ?? 0);
  }

  const recentWithRevenue = recent.map((c) => {
    const base = {
      id: c.id,
      name: c.name,
      date: c.startDate ? c.startDate.toISOString() : null,
      status: c.status,
      approvalStatus: c.approvalStatus,
      approvalRemarks: c.approvalRemarks,
      ticketsSold: c._count.tickets,
    };
    if (!canViewAnalytics) return base;
    return { ...base, revenue: Math.round((revenueByCampaign.get(c.id) ?? 0) / 100) };
  });

  // Event Partner Analytics — visitor/checkout funnel for this org's own
  // campaigns only, over the same TICKETING_WINDOW_DAYS window the
  // platform-wide dashboard uses. Behind canViewAnalytics like the
  // sales/revenue blocks above (same reasoning: gate/low-privilege staff
  // get shell navigation, not the organization's traffic or money data) —
  // the extra queries only run when that gate is open.
  let ticketing: PartnerStats["ticketing"] | undefined;
  if (canViewAnalytics) {
    const [visitorSessions, checkoutStartedRows, successfulOrders30d, abandonedCount, expiredCount] = await Promise.all([
      prisma.analyticsSession.findMany({
        where: { createdAt: { gte: monthStart }, campaign: { organizationId } },
        select: { sessionId: true, firstSource: true, firstMedium: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { createdAt: { gte: monthStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED, campaign: { organizationId } },
        select: { sessionId: true },
        distinct: ["sessionId"],
      }),
      prisma.order.count({ where: { campaign: { organizationId }, status: "PAID", paidAt: { gte: monthStart } } }),
      prisma.analyticsEvent.count({ where: { createdAt: { gte: monthStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_ABANDONED, campaign: { organizationId } } }),
      prisma.analyticsEvent.count({ where: { createdAt: { gte: monthStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_EXPIRED, campaign: { organizationId } } }),
    ]);

    const trafficMap = new Map<string, { source: string; medium: string; sessions: number }>();
    for (const s of visitorSessions) {
      const source = s.firstSource || "Direct";
      const medium = s.firstMedium || "None";
      const key = `${source}::${medium}`;
      const entry = trafficMap.get(key) ?? { source, medium, sessions: 0 };
      entry.sessions += 1;
      trafficMap.set(key, entry);
    }
    const topTrafficSources = Array.from(trafficMap.values())
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 5);

    ticketing = {
      windowDays: TICKETING_WINDOW_DAYS,
      visitors: visitorSessions.length,
      checkoutStarted: checkoutStartedRows.length,
      successfulOrders: successfulOrders30d,
      abandoned: abandonedCount + expiredCount,
      topTrafficSources,
    };
  }

  // Revenue, ticket-sale counts and commercial aggregates require
  // VIEW_ANALYTICS — see R2-02: gate/low-privilege staff still hit this for
  // shell navigation (event counts), but must not see the organization's money.
  return {
    scope: "partner",
    totals: {
      totalEvents,
      liveEvents,
      upcomingEvents,
      completedEvents,
      draftEvents,
      pendingApprovalEvents,
      ...(canViewAnalytics
        ? {
            totalTicketsSold: ticketsSoldAgg,
            totalAttendees: attendeesCount,
            totalRevenue: Math.round((revenueAllTime._sum.totalPaise ?? 0) / 100),
          }
        : {}),
    },
    ...(canViewAnalytics
      ? {
          sales: {
            today: revenueToday._count,
            thisWeek: revenueWeek._count,
            thisMonth: revenueMonth._count,
          },
          revenue: {
            gross: Math.round((revenueAllTime._sum.grossListedPaise ?? 0) / 100),
            discounts: Math.round((revenueAllTime._sum.discountPaise ?? 0) / 100),
            taxes: Math.round(((revenueAllTime._sum.cgstAmountPaise ?? 0) + (revenueAllTime._sum.sgstAmountPaise ?? 0)) / 100),
            net: Math.round((revenueAllTime._sum.totalPaise ?? 0) / 100),
          },
          ...(ticketing ? { ticketing } : {}),
        }
      : {}),
    recentEvents: recentWithRevenue,
  } as PartnerStats;
}

/** Platform-wide dashboard (Super Admin) — spec sections 13 & 25. */
export async function getPlatformDashboardStats(): Promise<PlatformStats> {
  const windowStart = new Date(Date.now() - TICKETING_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const [
    totalCampaigns,
    liveCampaigns,
    draftCampaigns,
    totalParticipants,
    totalAttempts,
    recent,
    visitorSessions,
    checkoutStartedRows,
    successfulOrders30d,
    abandonedCount,
    expiredCount,
    checkins30d,
    revenueAgg,
  ] = await Promise.all([
    prisma.campaign.count({ where: { ...EVENTS_ONLY } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, status: "LIVE" } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, status: "DRAFT" } }),
    prisma.participant.count(),
    prisma.attempt.count({ where: { status: "SUBMITTED" } }),
    prisma.campaign.findMany({
      where: { ...EVENTS_ONLY },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { _count: { select: { participants: true } } },
    }) as Promise<RecentCampaign[]>,
    prisma.analyticsSession.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { sessionId: true, firstSource: true, firstMedium: true },
    }),
    prisma.analyticsEvent.findMany({
      where: { createdAt: { gte: windowStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED },
      select: { sessionId: true },
      distinct: ["sessionId"],
    }),
    prisma.order.count({ where: { status: "PAID", paidAt: { gte: windowStart } } }),
    prisma.analyticsEvent.count({ where: { createdAt: { gte: windowStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_ABANDONED } }),
    prisma.analyticsEvent.count({ where: { createdAt: { gte: windowStart }, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_EXPIRED } }),
    prisma.ticket.count({ where: { status: "CHECKED_IN", checkedInAt: { gte: windowStart } } }),
    prisma.order.aggregate({ where: { status: "PAID", paidAt: { gte: windowStart } }, _sum: { totalAmount: true } }),
  ]);

  const paidOrdersForTrend = await prisma.order.findMany({
    where: { status: "PAID", paidAt: { gte: windowStart } },
    select: { paidAt: true, totalAmount: true },
  });
  const dailyMap = new Map<string, number>();
  for (const o of paidOrdersForTrend) {
    if (!o.paidAt) continue;
    const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(o.paidAt);
    dailyMap.set(dayKey, (dailyMap.get(dayKey) ?? 0) + o.totalAmount);
  }
  const dailySales = Array.from({ length: TICKETING_WINDOW_DAYS }, (_, i) => {
    const d = new Date(windowStart.getTime() + i * 24 * 60 * 60 * 1000);
    const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
    return { date: dayKey, revenue: dailyMap.get(dayKey) ?? 0 };
  });

  const trafficMap = new Map<string, { source: string; medium: string; sessions: number }>();
  for (const s of visitorSessions) {
    const source = s.firstSource || "Direct";
    const medium = s.firstMedium || "None";
    const key = `${source}::${medium}`;
    const entry = trafficMap.get(key) ?? { source, medium, sessions: 0 };
    entry.sessions += 1;
    trafficMap.set(key, entry);
  }
  const topTrafficSources = Array.from(trafficMap.values())
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 5);

  const [totalPartners, activePartners, pendingPartnerApprovals, livePartnerEvents, totalPartnerEvents, partnerRevenueAgg] = await Promise.all([
    prisma.organization.count(),
    prisma.organization.count({ where: { status: "ACTIVE" } }),
    prisma.campaign.count({
      where: { ...EVENTS_ONLY, organizationId: { not: null }, approvalStatus: { in: [APPROVAL_STATUSES.PENDING_APPROVAL, APPROVAL_STATUSES.CHANGES_REQUESTED, APPROVAL_STATUSES.PENDING_REAPPROVAL] } },
    }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId: { not: null }, status: "LIVE" } }),
    prisma.campaign.count({ where: { ...EVENTS_ONLY, organizationId: { not: null } } }),
    prisma.order.aggregate({ where: { campaign: { organizationId: { not: null } }, status: "PAID" }, _sum: { totalPaise: true } }),
  ]);

  return {
    scope: "platform",
    eventPartners: {
      totalPartners,
      activePartners,
      pendingApprovals: pendingPartnerApprovals,
      liveEvents: livePartnerEvents,
      totalEvents: totalPartnerEvents,
      ticketRevenue: Math.round((partnerRevenueAgg._sum.totalPaise ?? 0) / 100),
    },
    totalCampaigns,
    liveCampaigns,
    draftCampaigns,
    totalParticipants,
    totalAttempts,
    recentCampaigns: recent.map((c: RecentCampaign) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      createdAt: c.createdAt.toISOString(),
      participantCount: c._count.participants,
    })),
    ticketing: {
      windowDays: TICKETING_WINDOW_DAYS,
      visitors: visitorSessions.length,
      checkoutStarted: checkoutStartedRows.length,
      successfulOrders: successfulOrders30d,
      abandoned: abandonedCount + expiredCount,
      checkins: checkins30d,
      revenue: revenueAgg._sum.totalAmount ?? 0,
      topTrafficSources,
      dailySales,
    },
  } as PlatformStats;
}
