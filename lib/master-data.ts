import type { Prisma } from "@prisma/client";

/**
 * Shared building blocks for the Super Admin "Master Data" module
 * (app/admin/(shell)/master-data/*, app/api/admin/master-data/*) — a
 * cross-campaign view (Bookings / Competitions / Walk-ins / Customer
 * Master) that must always combine Super-Admin-owned events and Event
 * Partner-owned events, with a mandatory, non-spoofable "Event Source" on
 * every row.
 *
 * Every activity model this module reports on (Order, Participant/Attempt,
 * WalkIn, and later EventRegistration) only ever carries a `campaignId` —
 * there is no "source" column anywhere for an admin or an uploaded
 * spreadsheet to set directly. Event Source is always DERIVED from
 * Campaign.organizationId (null = platform/Super-Admin-owned; set = that
 * Organization/Event Partner owns it — see the doc comment on
 * Campaign.organizationId in prisma/schema.prisma) via deriveEventSource()
 * below, which is the one and only function anywhere in this module that
 * decides what a row's Event Source is.
 */

export type EventSourceFilter = "ALL" | "SUPER_ADMIN" | "PARTNER";

export type EventSource =
  | { kind: "SUPER_ADMIN" }
  | { kind: "EVENT_PARTNER"; organizationId: string; organizationName: string };

/** The only place Event Source is ever computed. Always pass the campaign
 *  relation selected with at least `{ organizationId: true, organization:
 *  { select: { name: true } } }` — never trust any other field. */
export function deriveEventSource(campaign: {
  organizationId: string | null;
  organization?: { name: string } | null;
}): EventSource {
  if (!campaign.organizationId) return { kind: "SUPER_ADMIN" };
  return {
    kind: "EVENT_PARTNER",
    organizationId: campaign.organizationId,
    organizationName: campaign.organization?.name ?? "Unknown Partner",
  };
}

export function eventSourceLabel(source: EventSource): string {
  return source.kind === "SUPER_ADMIN" ? "Super Admin" : source.organizationName;
}

export function parseEventSourceFilter(raw: string | null): EventSourceFilter {
  return raw === "SUPER_ADMIN" || raw === "PARTNER" ? raw : "ALL";
}

/** The Event Source / Event Partner half of the spec's three-level filter
 *  model (Event Source -> Event Partner -> Created By) — the third level,
 *  Created By, is activity-type specific (a booking's is always "Customer
 *  (self-service)"; a walk-in's is a real staff member) and is built per
 *  tab, not here. Returns a relation filter to spread into an activity
 *  model's `where: { campaign: { ...this } }`. */
export function buildCampaignRelationFilter(params: {
  eventSource: EventSourceFilter;
  organizationId: string | null;
}): Prisma.CampaignWhereInput {
  if (params.eventSource === "SUPER_ADMIN") return { organizationId: null };
  if (params.eventSource === "PARTNER") {
    return { organizationId: params.organizationId ? params.organizationId : { not: null } };
  }
  return {};
}

/** Shared page/pageSize query-param parsing — every Master Data list route
 *  uses the same params and the same sane bounds (never an unbounded page
 *  size that lets one request pull the entire table). */
export function parsePagination(searchParams: URLSearchParams, defaultPageSize = 50, maxPageSize = 200) {
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.min(
    maxPageSize,
    Math.max(1, parseInt(searchParams.get("pageSize") || String(defaultPageSize), 10) || defaultPageSize)
  );
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** Shared `dateFrom`/`dateTo` (plain "YYYY-MM-DD") query-param parsing.
 *  Invalid/missing dates are silently dropped rather than throwing — a
 *  malformed query param should degrade to "no date filter", never a 500.
 *  `dateTo` is inclusive of the whole day. */
export function parseDateRange(searchParams: URLSearchParams): { gte?: Date; lte?: Date } {
  const range: { gte?: Date; lte?: Date } = {};
  const from = searchParams.get("dateFrom");
  const to = searchParams.get("dateTo");
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) range.gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      range.lte = d;
    }
  }
  return range;
}

/** Hard cap on export row counts. A route that hits this must say so in the
 *  response (422 with a clear message) rather than silently truncating the
 *  file — see each export route's handling of this constant. */
export const EXPORT_ROW_CAP = 50_000;

const CAMPAIGN_SOURCE_SELECT = {
  id: true,
  name: true,
  code: true,
  type: true,
  organizationId: true,
  organization: { select: { name: true } },
} as const;

/** The exact `campaign: { select: ... } }` include every Master Data list/
 *  export query should use — keeps every route selecting the same shape
 *  deriveEventSource() expects, and nothing more than that. `type` is
 *  included so the Competitions tab can label each entry Quiz vs Spin Wheel
 *  without a second query — Bookings/Customer Master simply ignore it. */
export function campaignSourceSelect() {
  return CAMPAIGN_SOURCE_SELECT;
}

export type CampaignForSource = {
  id: string;
  name: string;
  code: string;
  type: string | null;
  organizationId: string | null;
  organization: { name: string } | null;
};

/** Shared free-text search across the fields every tab's search box should
 *  match against a normalized, non-empty query — buyer/collector/participant
 *  name, mobile (raw contains — these are ALWAYS stored +91XXXXXXXXXX in
 *  this codebase, see lib/validators.ts#normalizeMobile, so a partial
 *  digit sequence still matches), and email where the model has one. */
export function parseSearchQuery(searchParams: URLSearchParams): string | null {
  const q = searchParams.get("q")?.trim();
  return q && q.length > 0 ? q : null;
}

/**
 * Builds the Order `where` clause for the Bookings tab (list route and
 * export route both call this, so the exported rows can never disagree
 * with what's on screen). Filters: eventSource/organizationId/campaignId
 * (Event Source + Event Partner + Event), status, dateFrom/dateTo (on
 * createdAt), q (buyer name / mobile / email / Order id).
 */
export function buildBookingsWhere(searchParams: URLSearchParams): Prisma.OrderWhereInput {
  const eventSource = parseEventSourceFilter(searchParams.get("eventSource"));
  const organizationId = searchParams.get("organizationId");
  const campaignId = searchParams.get("campaignId");
  const status = searchParams.get("status");
  const q = parseSearchQuery(searchParams);
  const dateRange = parseDateRange(searchParams);
  const campaignFilter = buildCampaignRelationFilter({ eventSource, organizationId });

  const where: Prisma.OrderWhereInput = {
    ...(campaignId ? { campaignId } : {}),
    ...(status ? { status } : {}),
    ...(Object.keys(dateRange).length ? { createdAt: dateRange } : {}),
    ...(Object.keys(campaignFilter).length ? { campaign: campaignFilter } : {}),
    ...(q
      ? {
          OR: [
            { buyerName: { contains: q, mode: "insensitive" } },
            { buyerMobile: { contains: q } },
            { buyerEmail: { contains: q, mode: "insensitive" } },
            { id: { contains: q } },
          ],
        }
      : {}),
  };
  return where;
}

/** Bookings are always self-service checkout — no admin/staff order-
 *  creation route exists anywhere in this codebase (confirmed by reading
 *  every route under app/api/**\/orders and app/api/public/**\/checkout).
 *  Fixed value rather than a lookup, since there is nothing to look up. */
export const BOOKING_CREATED_BY = "Customer (self-service booking)";

/** Same reasoning as BOOKING_CREATED_BY — the only place a Participant/
 *  Attempt is ever created is app/api/public/campaigns/[code]/register/route.ts
 *  (confirmed by grep across app/ and lib/), the public self-service quiz/
 *  spin-wheel entry flow. No admin/staff route creates a competition entry
 *  on someone's behalf. */
export const COMPETITION_CREATED_BY = "Participant (self-service entry)";

/**
 * Builds the Attempt `where` clause for the Competitions tab (list route and
 * export route both call this). Attempt has no direct relation to Campaign
 * — only Participant does (Attempt -> Participant -> Campaign) — so the
 * Event Source / Event Partner / Event / competition-type filters all nest
 * under `participant: { campaign: {...} } }` rather than a top-level
 * `campaign` key the way buildBookingsWhere's Order-based filter can.
 * Filters: eventSource/organizationId/campaignId/competitionType (Event
 * Source + Event Partner + Event + Quiz-vs-Spin-Wheel), status
 * (IN_PROGRESS/SUBMITTED), dateFrom/dateTo (on startedAt), q (participant
 * name / mobile).
 */
export function buildCompetitionsWhere(searchParams: URLSearchParams): Prisma.AttemptWhereInput {
  const eventSource = parseEventSourceFilter(searchParams.get("eventSource"));
  const organizationId = searchParams.get("organizationId");
  const campaignId = searchParams.get("campaignId");
  const competitionType = searchParams.get("competitionType");
  const status = searchParams.get("status");
  const q = parseSearchQuery(searchParams);
  const dateRange = parseDateRange(searchParams);
  const campaignFilter = buildCampaignRelationFilter({ eventSource, organizationId });

  const campaignWhere: Prisma.CampaignWhereInput = {
    ...(campaignId ? { id: campaignId } : {}),
    ...(competitionType === "QUIZ" || competitionType === "SPIN_WHEEL" ? { type: competitionType } : {}),
    ...campaignFilter,
  };

  const participantWhere: Prisma.ParticipantWhereInput = {
    ...(Object.keys(campaignWhere).length ? { campaign: campaignWhere } : {}),
    ...(q ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { mobile: { contains: q } }] } : {}),
  };

  const where: Prisma.AttemptWhereInput = {
    ...(status === "IN_PROGRESS" || status === "SUBMITTED" ? { status } : {}),
    ...(Object.keys(dateRange).length ? { startedAt: dateRange } : {}),
    ...(Object.keys(participantWhere).length ? { participant: participantWhere } : {}),
  };
  return where;
}

/**
 * Builds the WalkIn `where` clause for the Walk-ins tab (list route and
 * export route both call this). Unlike Competitions/Attempt, WalkIn has a
 * direct `campaign` relation, so this mirrors buildBookingsWhere's simpler
 * top-level `campaign: {...}` shape rather than buildCompetitionsWhere's
 * nested participant.campaign indirection. Filters: eventSource/
 * organizationId/campaignId (Event Source + Event Partner + Event),
 * dateFrom/dateTo (on createdAt), q (name / mobile).
 */
export function buildWalkInsWhere(searchParams: URLSearchParams): Prisma.WalkInWhereInput {
  const eventSource = parseEventSourceFilter(searchParams.get("eventSource"));
  const organizationId = searchParams.get("organizationId");
  const campaignId = searchParams.get("campaignId");
  const q = parseSearchQuery(searchParams);
  const dateRange = parseDateRange(searchParams);
  const campaignFilter = buildCampaignRelationFilter({ eventSource, organizationId });

  const where: Prisma.WalkInWhereInput = {
    ...(campaignId ? { campaignId } : {}),
    ...(Object.keys(dateRange).length ? { createdAt: dateRange } : {}),
    ...(Object.keys(campaignFilter).length ? { campaign: campaignFilter } : {}),
    ...(q
      ? {
          OR: [{ fullName: { contains: q, mode: "insensitive" } }, { mobile: { contains: q } }],
        }
      : {}),
  };
  return where;
}

/** Company Data (CompanyContact) filtering, shared by the list and export
 *  routes so a filtered export always matches what's on screen — same
 *  arrangement as buildWalkInsWhere() above.
 *
 *  Lives here rather than in the list route because a Next.js App Router
 *  route.ts may only export HTTP handlers and route-segment config; any
 *  other export fails the build. */
export function buildCompanyContactsWhere(searchParams: URLSearchParams) {
  const q = searchParams.get("q")?.trim();
  const eventName = searchParams.get("eventName")?.trim();
  const range = parseDateRange(searchParams);

  return {
    ...(Object.keys(range).length ? { createdAt: range } : {}),
    ...(eventName ? { eventName: { contains: eventName, mode: "insensitive" as const } } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { mobile: { contains: q } },
          ],
        }
      : {}),
  };
}
