import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";

// Same funnel/traffic/ticket-phase/daily-sales aggregation as
// GET /api/campaigns/[id]/analytics, flattened into one downloadable sheet
// (spec section 20) instead of a JSON response for the Analytics tab's UI.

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
  { eventType: ANALYTICS_EVENT_TYPES.EVENT_PAGE_VIEW, label: "Page Views" },
  { eventType: ANALYTICS_EVENT_TYPES.TICKET_PAGE_VIEW, label: "Viewed Tickets" },
  { eventType: ANALYTICS_EVENT_TYPES.TICKET_SELECTED, label: "Selected a Ticket" },
  { eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED, label: "Started Checkout" },
  { eventType: ANALYTICS_EVENT_TYPES.PAYMENT_SUCCESS, label: "Paid" },
  { eventType: ANALYTICS_EVENT_TYPES.CHECKIN_SUCCESS, label: "Checked In" },
] as const;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ANALYTICS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const to = req.nextUrl.searchParams.get("to") || todayIST();
    const from = req.nextUrl.searchParams.get("from") || addDaysToDateString(to, -29);
    const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;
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

    const sessionsInRange = await prisma.analyticsSession.findMany({
      where: { campaignId: params.id, createdAt: { gte: rangeStart, lte: rangeEnd } },
      select: { firstSource: true, firstMedium: true, deviceType: true, platform: true },
    });
    const trafficMap = new Map<string, { source: string; medium: string; sessions: number; orders: number; revenue: number }>();
    const deviceMap = new Map<string, number>();
    const platformMap = new Map<string, number>();
    function trafficKey(source: string | null, medium: string | null) {
      const s = source || "Direct";
      const m = medium || "None";
      const key = `${s}::${m}`;
      let entry = trafficMap.get(key);
      if (!entry) {
        entry = { source: s, medium: m, sessions: 0, orders: 0, revenue: 0 };
        trafficMap.set(key, entry);
      }
      return entry;
    }
    for (const s of sessionsInRange) {
      trafficKey(s.firstSource, s.firstMedium).sessions += 1;
      deviceMap.set(s.deviceType || "UNKNOWN", (deviceMap.get(s.deviceType || "UNKNOWN") ?? 0) + 1);
      platformMap.set(s.platform || "UNKNOWN", (platformMap.get(s.platform || "UNKNOWN") ?? 0) + 1);
    }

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
      const entry = trafficKey(src?.source ?? null, src?.medium ?? null);
      entry.orders += 1;
      entry.revenue += o.totalAmount;
    }

    const phases = await prisma.ticketPhase.findMany({
      where: { ticketType: { campaignId: params.id } },
      orderBy: [{ ticketTypeId: "asc" }, { sequence: "asc" }],
      select: {
        name: true,
        status: true,
        allocation: true,
        soldCount: true,
        ticketType: { select: { name: true } },
        orders: { where: { status: "PAID", paidAt: { gte: rangeStart, lte: rangeEnd } }, select: { totalAmount: true, quantity: true } },
        tickets: { where: { status: "CHECKED_IN", checkedInAt: { gte: rangeStart, lte: rangeEnd } }, select: { id: true } },
      },
    });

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

    const rows: (string | number)[][] = [];
    rows.push([`${campaign.name} — Analytics Export`]);
    rows.push([`Range: ${from} to ${to} (IST)`]);
    rows.push([]);

    rows.push(["Funnel Step", "Sessions"]);
    for (const step of FUNNEL_STEPS) rows.push([step.label, funnelCounts.get(step.eventType) ?? 0]);
    rows.push([]);

    rows.push(["Traffic Source", "Medium", "Sessions", "Orders", "Revenue (₹)"]);
    for (const t of Array.from(trafficMap.values()).sort((a, b) => b.sessions - a.sessions)) {
      rows.push([t.source, t.medium, t.sessions, t.orders, t.revenue]);
    }
    rows.push([]);

    rows.push(["Device Type", "Sessions"]);
    for (const [k, v] of deviceMap.entries()) rows.push([k, v]);
    rows.push([]);

    rows.push(["Platform", "Sessions"]);
    for (const [k, v] of platformMap.entries()) rows.push([k, v]);
    rows.push([]);

    rows.push(["Ticket Type", "Phase", "Status", "Sold", "Allocation", "Orders (range)", "Tickets Sold (range)", "Revenue (range, ₹)", "Checked In (range)"]);
    for (const p of phases) {
      const ordersInRange = p.orders.length;
      const ticketsSoldInRange = p.orders.reduce((sum, o) => sum + o.quantity, 0);
      const revenueInRange = p.orders.reduce((sum, o) => sum + o.totalAmount, 0);
      rows.push([p.ticketType.name, p.name, p.status, p.soldCount, p.allocation, ordersInRange, ticketsSoldInRange, revenueInRange, p.tickets.length]);
    }
    rows.push([]);

    rows.push(["Date", "Orders", "Revenue (₹)"]);
    for (let i = 0; i < dayCount; i++) {
      const day = addDaysToDateString(from, i);
      const entry = dailyMap.get(day) ?? { orders: 0, revenue: 0 };
      rows.push([day, entry.orders, entry.revenue]);
    }

    const { buffer, contentType, extension } = buildExportBuffer(["UNLISTEDD Analytics"], rows, "Analytics", format);

    return new NextResponse(toResponseBody(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${campaign.code}-analytics-${from}-to-${to}.${extension}"`,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not export analytics.");
  }
}
