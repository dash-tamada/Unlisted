import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { getLiveDashboardSummary } from "@/lib/live-dashboard";
import { generateLiveDashboardAccessCode } from "@/lib/event-code";
import type { Prisma } from "@prisma/client";

// This is a polling endpoint (the admin Live Dashboard refetches it every
// few seconds while open) so it must never be cached — a stale response
// here directly means a check-in staff just scanned someone and the
// dashboard doesn't move.
export const dynamic = "force-dynamic";

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 150;
const MAX_QUERY_LEN = 100;

function clampLimit(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { id: true, code: true, eventType: true, liveDashboardEnabled: true, liveDashboardAccessCode: true },
  });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const url = new URL(req.url);
  const detailSectionRaw = url.searchParams.get("detail");
  const detailListRaw = url.searchParams.get("list");
  const qRaw = (url.searchParams.get("q") || "").trim().slice(0, MAX_QUERY_LEN);
  const ticketTypeIdRaw = url.searchParams.get("ticketTypeId");
  const limit = clampLimit(url.searchParams.get("limit"));

  // Allowlist every enum-shaped input — never let a query param decide a
  // Prisma where clause without being checked against a known set first.
  const detailSection = detailSectionRaw === "registrations" || detailSectionRaw === "tickets" ? detailSectionRaw : null;
  const detailList = detailListRaw === "checkedin" || detailListRaw === "balance" ? detailListRaw : null;

  // Aggregate counts — shared with the public, access-code-gated route so
  // the two can never disagree on a number (see lib/live-dashboard.ts).
  const { registration: registrationSummary, tickets: ticketSummary } = await getLiveDashboardSummary(params.id);

  // ---- Detail list (only the section/list actually being viewed, capped + searchable) ----
  // Admin-only — never exposed by the public route.
  let detail:
    | {
        section: "registrations" | "tickets";
        list: "checkedin" | "balance";
        matchedCount: number;
        truncated: boolean;
        rows: unknown[];
      }
    | null = null;

  if (detailSection === "registrations" && detailList) {
    const statusFilter: Prisma.EventRegistrationWhereInput =
      detailList === "checkedin" ? { status: "CHECKED_IN" } : { status: { not: "CHECKED_IN" } };
    const searchFilter: Prisma.EventRegistrationWhereInput = qRaw
      ? {
          OR: [
            { fullName: { contains: qRaw, mode: "insensitive" } },
            { mobile: { contains: qRaw } },
            { uniqueCode: { contains: qRaw.toUpperCase() } },
          ],
        }
      : {};
    const where: Prisma.EventRegistrationWhereInput = { campaignId: params.id, AND: [statusFilter, searchFilter] };
    const [matchedCount, rows] = await Promise.all([
      prisma.eventRegistration.count({ where }),
      prisma.eventRegistration.findMany({
        where,
        select: {
          id: true,
          fullName: true,
          mobile: true,
          status: true,
          uniqueCode: true,
          checkedInAt: true,
          checkedInByName: true,
          createdAt: true,
        },
        orderBy: detailList === "checkedin" ? { checkedInAt: "desc" } : { createdAt: "desc" },
        take: limit,
      }),
    ]);
    detail = { section: "registrations", list: detailList, matchedCount, truncated: matchedCount > rows.length, rows };
  } else if (detailSection === "tickets" && detailList) {
    // Validate ticketTypeId against the summary we just computed — it
    // already lists every ticket type that actually has tickets on this
    // campaign, so this is the same allowlist-before-use check as before,
    // just without a second DB round trip to build it.
    const ticketTypeId =
      ticketTypeIdRaw && ticketSummary?.ticketTypes.some((t) => t.id === ticketTypeIdRaw) ? ticketTypeIdRaw : null;
    const statusFilter: Prisma.TicketWhereInput = detailList === "checkedin" ? { status: "CHECKED_IN" } : { status: "VALID" };
    const searchFilter: Prisma.TicketWhereInput = qRaw
      ? {
          OR: [
            { uniqueCode: { contains: qRaw.toUpperCase() } },
            { order: { buyerName: { contains: qRaw, mode: "insensitive" } } },
            { order: { buyerMobile: { contains: qRaw } } },
          ],
        }
      : {};
    const typeFilter: Prisma.TicketWhereInput = ticketTypeId ? { ticketPhase: { ticketTypeId } } : {};
    const where: Prisma.TicketWhereInput = { campaignId: params.id, AND: [statusFilter, searchFilter, typeFilter] };
    const [matchedCount, rows] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        select: {
          id: true,
          status: true,
          uniqueCode: true,
          checkedInAt: true,
          checkedInByName: true,
          ticketPhase: { select: { ticketType: { select: { id: true, name: true } } } },
          order: { select: { buyerName: true, buyerMobile: true } },
        },
        orderBy: detailList === "checkedin" ? { checkedInAt: "desc" } : { createdAt: "desc" },
        take: limit,
      }),
    ]);
    detail = {
      section: "tickets",
      list: detailList,
      matchedCount,
      truncated: matchedCount > rows.length,
      rows: rows.map((t) => ({
        id: t.id,
        buyerName: t.order.buyerName,
        buyerMobile: t.order.buyerMobile,
        ticketType: t.ticketPhase.ticketType.name,
        code: t.uniqueCode,
        checkedInAt: t.checkedInAt,
        checkedInByName: t.checkedInByName,
      })),
    };
  }

  // The Public Live Link box (URL + access code + enable toggle) is only
  // ever handed to a caller who could also change it via PATCH below —
  // never to a VIEW_ATTENDEES-only staff account that can see attendees
  // but shouldn't be the one deciding what's public.
  const canManagePublicLink = hasCapability(auth.actor, CAPABILITIES.MANAGE_EVENTS);
  const settings = canManagePublicLink
    ? { enabled: campaign.liveDashboardEnabled, accessCode: campaign.liveDashboardAccessCode }
    : null;

  return NextResponse.json({
    eventType: campaign.eventType,
    generatedAt: new Date().toISOString(),
    registration: registrationSummary,
    tickets: ticketSummary,
    detail,
    settings,
  });
}

/** Turns the public Live Dashboard link on/off and issues/rotates its
 *  access code. Deliberately a stricter capability than the GET above
 *  (MANAGE_EVENTS, not VIEW_ATTENDEES) — this decides what becomes
 *  reachable without any login at all, so it's the same bar as every other
 *  "make something public" toggle on a campaign (storefrontVisible, etc.),
 *  not the "can view attendees" bar. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { id: true, liveDashboardEnabled: true, liveDashboardAccessCode: true },
  });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { enabled, regenerateCode } = body as Record<string, unknown>;
  if (enabled !== undefined && typeof enabled !== "boolean") {
    return NextResponse.json({ error: "enabled must be true or false." }, { status: 400 });
  }
  if (regenerateCode !== undefined && typeof regenerateCode !== "boolean") {
    return NextResponse.json({ error: "regenerateCode must be true or false." }, { status: 400 });
  }

  const nextEnabled = typeof enabled === "boolean" ? enabled : campaign.liveDashboardEnabled;
  let nextCode = campaign.liveDashboardAccessCode;

  if (!nextEnabled) {
    // Turning it off always clears the code, so re-enabling later starts
    // from a fresh one instead of silently reviving a code that may
    // already have been shared, screenshotted, or written on a whiteboard.
    nextCode = null;
  } else if (regenerateCode === true || !nextCode) {
    nextCode = generateLiveDashboardAccessCode();
  }

  const updated = await prisma.campaign.update({
    where: { id: params.id },
    data: { liveDashboardEnabled: nextEnabled, liveDashboardAccessCode: nextCode },
    select: { liveDashboardEnabled: true, liveDashboardAccessCode: true },
  });

  return NextResponse.json({
    settings: { enabled: updated.liveDashboardEnabled, accessCode: updated.liveDashboardAccessCode },
  });
}
