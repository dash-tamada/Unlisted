import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";

// Every number here is computed live from AnalyticsEvent/AnalyticsSession/
// Order/Ticket for the requested date range — nothing is a stored counter
// or a placeholder figure (spec: "no fake analytics", "no hardcoded
// dashboard figures"). Funnel steps count DISTINCT sessions that reached
// that step (so a session re-selecting a ticket type five times still
// counts once); ticket-phase sold/revenue/check-in figures come straight
// from Order/Ticket, not from analytics events, since those tables are the
// authoritative record of what was actually sold and scanned.

function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}
function addDaysToDateString(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function startOfDayIST(dateStr: string): Date {
  return parseISTDateTimeLocal(`${dateStr}T00:00`);
}
function endOfDayIST(dateStr: string): Date {
  return new Date(parseISTDateTimeLocal(`${dateStr}T23:59`).getTime() + 59_999);
}

const FUNNEL_STEPS = [
  { key: "pageViews", eventType: ANALYTICS_EVENT_TYPES.EVENT_PAGE_VIEW, label: "Page Views" },
  { key: "ticketViews", eventType: ANALYTICS_EVENT_TYPES.TICKET_PAGE_VIEW, label: "Viewed Tickets" },
  { key: "ticketSelected", eventType: ANALYTICS_EVENT_TYPES.TICKET_SELECTED, label: "Selected a Ticket" },
  { key: "checkoutStarted", eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED, label: "Started Checkout" },
  { key: "paymentSuccess", eventType: ANALYTICS_EVENT_TYPES.PAYMENT_SUCCESS, label: "Paid" },
  { key: "checkedIn", eventType: ANALYTICS_EVENT_TYPES.CHECKIN_SUCCESS, label: "Checked In" },
] as const;

type TrafficEntry = { source: string; medium: string; sessions: number; orders: number; revenue: number };

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ANALYTICS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const to = req.nextUrl.searchParams.get("to") || todayIST();
    const from = req.nextUrl.searchParams.get("from") || addDaysToDateString(to, -29);
    const rangeStart = startOfDayIST(from);
    const rangeEnd = endOfDayIST(to);
    const eventWhere = { campaignId: params.id, createdAt: { gte: rangeStart, lte: rangeEnd } };

    const funnelRows = await prisma.analyticsEvent.findMany({
      where: { ...eventWhere, eventType: { in: FUNNEL_STEPS.map((s) => s.eventType) } },
      select: { eventType: true, sessionId: true },
      distinct: ["eventType", "sessionId"],
    });
    const funnelCounts = new Map<string, number>();
    for (const row of funnelRows) funnelCounts.set(row.eventType, (funnelCounts.get(row.eventType) ?? 0) + 1);
    const funnel = FUNNEL_STEPS.map((s) => ({ key: s.key, label: s.label, sessions: funnelCounts.get(s.eventType) ?? 0 }));

    const [abandoned, expired, failed] = await Promise.all([
      prisma.analyticsEvent.count({ where: { ...eventWhere, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_ABANDONED } }),
      prisma.analyticsEvent.count({ where: { ...eventWhere, eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_EXPIRED } }),
      prisma.analyticsEvent.count({ where: { ...eventWhere, eventType: ANALYTICS_EVENT_TYPES.PAYMENT_FAILED } }),
    ]);

    // Traffic sources + device/platform breakdown — read off each
    // visitor's AnalyticsSession (first-touch source/medium/device),
    // scoped to sessions first seen within this date range.
    const sessionsInRange = await prisma.analyticsSession.findMany({
      where: { campaignId: params.id, createdAt: { gte: rangeStart, lte: rangeEnd } },
      select: { sessionId: true, firstSource: true, firstMedium: true, deviceType: true, platform: true },
    });

    const trafficMap = new Map<string, TrafficEntry>();
    function trafficEntry(rawSource: string | null | undefined, rawMedium: string | null | undefined): TrafficEntry {
      const source = rawSource || "Direct";
      const medium = rawMedium || "None";
      const key = `${source}::${medium}`;
      let entry = trafficMap.get(key);
      if (!entry) {
        entry = { source, medium, sessions: 0, orders: 0, revenue: 0 };
        trafficMap.set(key, entry);
      }
      return entry;
    }

    const deviceMap = new Map<string, number>();
    const platformMap = new Map<string, number>();
    for (const s of sessionsInRange) {
      trafficEntry(s.firstSource, s.firstMedium).sessions += 1;
      const device = s.deviceType || "UNKNOWN";
      deviceMap.set(device, (deviceMap.get(device) ?? 0) + 1);
      const platform = s.platform || "UNKNOWN";
      platformMap.set(platform, (platformMap.get(platform) ?? 0) + 1);
    }

    // Attribute paid orders in range back to their buyer's originating
    // session (via the reservation created when they first held tickets —
    // see lib/tickets.ts) so each traffic source's real conversions/revenue
    // show up, not just its visit count.
    const paidOrders = await prisma.order.findMany({
      where: { campaignId: params.id, status: "PAID", paidAt: { gte: rangeStart, lte: rangeEnd } },
      select: { totalAmount: true, paidAt: true, reservation: { select: { sessionId: true } } },
    });
    const orderSessionIds = paidOrders.map((o) => o.reservation?.sessionId).filter((s): s is string => !!s);
    const orderSessions = orderSessionIds.length
      ? await prisma.analyticsSession.findMany({
          where: { campaignId: params.id, sessionId: { in: orderSessionIds } },
          select: { sessionId: true, firstSource: true, firstMedium: true },
        })
      : [];
    const sessionSourceById = new Map(orderSessions.map((s) => [s.sessionId, { source: s.firstSource, medium: s.firstMedium }]));

    for (const o of paidOrders) {
      const sid = o.reservation?.sessionId;
      const src = sid ? sessionSourceById.get(sid) : undefined;
      const entry = trafficEntry(src?.source, src?.medium);
      entry.orders += 1;
      entry.revenue += o.totalAmount;
    }

    // Ticket-phase breakdown — authoritative counts straight from
    // Order/Ticket, not analytics events. `soldCount`/`allocation` are
    // always the current, all-time state (inventory isn't a "date range"
    // concept); orders/revenue/check-ins below ARE scoped to the range.
    const phases = await prisma.ticketPhase.findMany({
      where: { ticketType: { campaignId: params.id } },
      orderBy: [{ ticketTypeId: "asc" }, { sequence: "asc" }],
      select: {
        id: true,
        name: true,
        status: true,
        allocation: true,
        soldCount: true,
        ticketType: { select: { name: true } },
        orders: { where: { status: "PAID", paidAt: { gte: rangeStart, lte: rangeEnd } }, select: { totalAmount: true, quantity: true } },
        tickets: { where: { status: "CHECKED_IN", checkedInAt: { gte: rangeStart, lte: rangeEnd } }, select: { id: true } },
      },
    });
    const ticketPhases = phases.map((p) => ({
      id: p.id,
      name: p.name,
      ticketTypeName: p.ticketType.name,
      status: p.status,
      allocation: p.allocation,
      soldCount: p.soldCount,
      ordersInRange: p.orders.length,
      ticketsSoldInRange: p.orders.reduce((sum, o) => sum + o.quantity, 0),
      revenueInRange: p.orders.reduce((sum, o) => sum + o.totalAmount, 0),
      checkedInInRange: p.tickets.length,
    }));

    // Daily sales trend for the range's own chart.
    const dailyMap = new Map<string, { orders: number; revenue: number }>();
    for (const o of paidOrders) {
      if (!o.paidAt) continue;
      const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(o.paidAt);
      const entry = dailyMap.get(dayKey) ?? { orders: 0, revenue: 0 };
      entry.orders += 1;
      entry.revenue += o.totalAmount;
      dailyMap.set(dayKey, entry);
    }
    const dayCount = Math.min(366, Math.round((endOfDayIST(to).getTime() - startOfDayIST(from).getTime()) / 86_400_000) + 1);
    const dailySales = Array.from({ length: dayCount }, (_, i) => {
      const day = addDaysToDateString(from, i);
      const entry = dailyMap.get(day) ?? { orders: 0, revenue: 0 };
      return { date: day, ...entry };
    });

    return NextResponse.json({
      range: { from, to },
      funnel,
      abandonment: { abandoned, expired, failed },
      trafficSources: Array.from(trafficMap.values()).sort((a, b) => b.sessions - a.sessions),
      devices: Array.from(deviceMap.entries()).map(([deviceType, sessions]) => ({ deviceType, sessions })),
      platforms: Array.from(platformMap.entries()).map(([platform, sessions]) => ({ platform, sessions })),
      ticketPhases,
      dailySales,
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load analytics.");
  }
}
