import { prisma } from "@/lib/prisma";
import { buildCampaignRelationFilter, type EventSourceFilter } from "@/lib/master-data";

/**
 * Customer Master — the fourth Master Data tab: "one deduplicated profile
 * per phone number, unifying bookings, competition entries, and walk-ins
 * into a single timeline" (the placeholder copy this replaces).
 *
 * Unlike Bookings/Competitions, there is no single table to query here.
 * Order (bookings), Participant (competition entries), and WalkIn each
 * independently record a name + mobile with no foreign key tying them
 * together — a phone number is the only thing that links one person's
 * booking, competition entry, and walk-in check-in. So this pulls all three,
 * groups them in application code by mobile, and returns one row per
 * distinct phone number.
 *
 * KNOWN LIMITATION, stated plainly (matching this codebase's own convention
 * of surfacing constraints rather than hiding them — see e.g. lib/refunds.ts
 * and lib/brevo.ts's doc comments): this loads every matching Order/
 * Participant/WalkIn row into memory to group them. That's fine at this
 * platform's current scale, but if bookings + competition entries + walk-ins
 * ever grow into the tens of thousands, this should move to a real SQL
 * GROUP BY (or a denormalized/materialized customer table refreshed on
 * write) instead of grouping in JS.
 */

export type CustomerActivitySource = "BOOKING" | "COMPETITION" | "WALK_IN" | "COMPANY_DATA";

export type CustomerMasterRow = {
  /** Grouping key — always +91XXXXXXXXXX (lib/validators.ts#normalizeMobile's
   *  stored format), so no further normalization is needed before grouping. */
  mobile: string;
  name: string;
  email: string | null;
  bookingsCount: number;
  competitionsCount: number;
  walkInsCount: number;
  companyDataCount: number;
  totalActivity: number;
  /** True when the name came from an admin typing it in (CustomerProfile)
   *  rather than from an activity row. */
  nameIsManual: boolean;
  distinctEvents: number;
  firstSeenAt: Date;
  lastActivityAt: Date;
  sources: CustomerActivitySource[];
  /** Distinct, non-null CompanyContact.sourceName values behind this
   *  customer's companyDataCount — e.g. ["Old Paper Register", "Instagram
   *  DMs"]. Empty whenever companyDataCount is 0 (including when Company
   *  Data is excluded by an active event filter — see includeCompanyContacts
   *  below). Surfaces the "where did this contact come from" the Import
   *  Existing Data panel's Source Name field records. */
  companyDataSourceNames: string[];
  /** The ONE source name to show when only one can be shown — exports, a
   *  single-column report. It is the sourceName of this customer's most
   *  recent CompanyContact row (ties broken by the first one seen), so a
   *  contact who was later re-uploaded under a new list reads as that new
   *  list. null whenever companyDataSourceNames is empty. When a Source Name
   *  filter is active this always equals that filter, because only matching
   *  CompanyContact rows are fetched. */
  companyDataSourceName: string | null;
};

type ActivityFilterParams = {
  eventSource: EventSourceFilter;
  organizationId: string | null;
  campaignId: string | null;
  dateRange: { gte?: Date; lte?: Date };
  /** Restricts the result to customers who have at least one CompanyContact
   *  row with this exact Source Name — a customer-level filter (which
   *  mobiles appear at all), not a per-bucket one, so a matching customer's
   *  bookings/competitions/walk-ins still show in full. Null/blank = no
   *  restriction. */
  sourceName: string | null;
};

/**
 * Gathers every matching Order/Participant/WalkIn row (each filtered to the
 * same Event Source / Event Partner / Event / date range the caller asked
 * for — this is what makes "Customer Master filtered to Super Admin events"
 * mean "only their activity on Super Admin events counts," not "show anyone
 * with any matching activity, plus every other unrelated thing they've ever
 * done"), then groups them into one row per mobile number.
 *
 * A customer with zero matching activity after filtering simply doesn't
 * appear — same "the filtered view is the truth" rule the other three tabs
 * follow.
 */
export async function buildCustomerMasterRows(params: ActivityFilterParams): Promise<CustomerMasterRow[]> {
  const campaignFilter = buildCampaignRelationFilter({ eventSource: params.eventSource, organizationId: params.organizationId });
  const campaignWhere = {
    ...(params.campaignId ? { id: params.campaignId } : {}),
    ...campaignFilter,
  };
  const hasCampaignFilter = Object.keys(campaignWhere).length > 0;
  const hasDateFilter = Object.keys(params.dateRange).length > 0;
  const sourceName = params.sourceName?.trim() || null;

  // Company Data rows belong to no event, so an event/source/partner filter
  // can't meaningfully include them — under such a filter they're excluded
  // rather than shown as if they matched it. With no event filter they are
  // exactly what "every contact we hold" should mean, so they count.
  const includeCompanyContacts = !hasCampaignFilter;

  // A Source Name filter always needs the matching CompanyContact rows —
  // to build the "which mobiles matched" allowlist below — even when an
  // active event filter means those rows won't themselves be counted
  // (includeCompanyContacts false). So this fetch runs whenever either is
  // true, filtered to the exact source name when one was asked for.
  const needCompanyContacts = includeCompanyContacts || !!sourceName;

  const [orders, participants, walkIns, companyContacts] = await Promise.all([
    prisma.order.findMany({
      where: {
        ...(hasDateFilter ? { createdAt: params.dateRange } : {}),
        ...(hasCampaignFilter ? { campaign: campaignWhere } : {}),
      },
      select: { buyerName: true, buyerMobile: true, buyerEmail: true, campaignId: true, createdAt: true },
    }),
    prisma.participant.findMany({
      where: {
        ...(hasDateFilter ? { createdAt: params.dateRange } : {}),
        ...(hasCampaignFilter ? { campaign: campaignWhere } : {}),
      },
      select: { fullName: true, mobile: true, campaignId: true, createdAt: true },
    }),
    prisma.walkIn.findMany({
      where: {
        ...(hasDateFilter ? { createdAt: params.dateRange } : {}),
        ...(hasCampaignFilter ? { campaign: campaignWhere } : {}),
      },
      select: { fullName: true, mobile: true, campaignId: true, createdAt: true },
    }),
    needCompanyContacts
      ? prisma.companyContact.findMany({
          where: {
            ...(hasDateFilter ? { createdAt: params.dateRange } : {}),
            ...(sourceName ? { sourceName } : {}),
          },
          select: { fullName: true, mobile: true, createdAt: true, sourceName: true },
        })
      : Promise.resolve([] as { fullName: string; mobile: string; createdAt: Date; sourceName: string | null }[]),
  ]);

  // When filtering by Source Name, only customers who have a matching
  // CompanyContact row appear at all — but once they appear, their full
  // profile (every booking/competition/walk-in, not just the Company Data
  // rows) still shows, same as any other Customer Master filter narrows
  // "who" without truncating "what" for the people who match.
  const allowedMobiles: Set<string> | null = sourceName ? new Set(companyContacts.map((c) => c.mobile)) : null;

  type Bucket = {
    mobile: string;
    // Latest-wins per field — the most recently-entered name/email is taken
    // to be the most likely to be current/correct.
    name: string;
    nameAt: Date;
    email: string | null;
    emailAt: Date;
    bookingsCount: number;
    competitionsCount: number;
    walkInsCount: number;
    companyDataCount: number;
    events: Set<string>;
    firstSeenAt: Date;
    lastActivityAt: Date;
    sources: Set<CustomerActivitySource>;
    companyDataSourceNames: Set<string>;
    companyDataSourceName: string | null;
    companyDataSourceNameAt: Date;
  };
  const buckets = new Map<string, Bucket>();

  function getBucket(mobile: string, name: string, at: Date): Bucket {
    let b = buckets.get(mobile);
    if (!b) {
      b = {
        mobile,
        name,
        nameAt: at,
        email: null,
        emailAt: new Date(0),
        bookingsCount: 0,
        competitionsCount: 0,
        walkInsCount: 0,
        companyDataCount: 0,
        events: new Set(),
        firstSeenAt: at,
        lastActivityAt: at,
        sources: new Set(),
        companyDataSourceNames: new Set(),
        companyDataSourceName: null,
        companyDataSourceNameAt: new Date(0),
      };
      buckets.set(mobile, b);
    }
    // A blank name never wins. Imported lists often carry a number with no
    // name, and those rows must not blank out — or block — a real name that
    // arrives on another row for the same number, whether it arrives before
    // or after in time. So: fill an empty name from ANY named row; once a
    // name exists, only a later named row replaces it.
    if (name && (!b.name || at > b.nameAt)) {
      b.name = name;
      b.nameAt = at;
    }
    if (at < b.firstSeenAt) b.firstSeenAt = at;
    if (at > b.lastActivityAt) b.lastActivityAt = at;
    return b;
  }

  for (const o of orders) {
    if (!o.buyerMobile) continue;
    if (allowedMobiles && !allowedMobiles.has(o.buyerMobile)) continue;
    const b = getBucket(o.buyerMobile, o.buyerName, o.createdAt);
    b.bookingsCount++;
    b.events.add(o.campaignId);
    b.sources.add("BOOKING");
    if (o.buyerEmail && o.createdAt > b.emailAt) {
      b.email = o.buyerEmail;
      b.emailAt = o.createdAt;
    }
  }
  for (const p of participants) {
    if (!p.mobile) continue;
    if (allowedMobiles && !allowedMobiles.has(p.mobile)) continue;
    const b = getBucket(p.mobile, p.fullName, p.createdAt);
    b.competitionsCount++;
    b.events.add(p.campaignId);
    b.sources.add("COMPETITION");
  }
  for (const w of walkIns) {
    if (!w.mobile) continue;
    if (allowedMobiles && !allowedMobiles.has(w.mobile)) continue;
    const b = getBucket(w.mobile, w.fullName, w.createdAt);
    b.walkInsCount++;
    b.events.add(w.campaignId);
    b.sources.add("WALK_IN");
  }
  if (includeCompanyContacts) {
    for (const c of companyContacts) {
      if (!c.mobile) continue;
      if (allowedMobiles && !allowedMobiles.has(c.mobile)) continue;
      const b = getBucket(c.mobile, c.fullName, c.createdAt);
      b.companyDataCount++;
      // Deliberately not added to `events`: a company contact has no campaign,
      // so counting it would inflate "events attended" for a contact who has
      // attended none.
      b.sources.add("COMPANY_DATA");
      if (c.sourceName) {
        b.companyDataSourceNames.add(c.sourceName);
        if (!b.companyDataSourceName || c.createdAt > b.companyDataSourceNameAt) {
          b.companyDataSourceName = c.sourceName;
          b.companyDataSourceNameAt = c.createdAt;
        }
      }
    }
  }

  // Admin-typed names win over anything derived from activity rows.
  //
  // Deliberately non-fatal: CustomerProfile is an ADDITION to this tab, not
  // a dependency of it. If its migration hasn't reached the database yet
  // (a deploy that shipped the code before `prisma migrate deploy` ran), the
  // whole Customer Master tab used to 500 — losing bookings, competitions
  // and walk-ins over a feature none of them need. Now it degrades to the
  // derived names, which is exactly how this tab behaved before manual
  // names existed.
  let profiles: { mobile: string; name: string }[] = [];
  if (buckets.size) {
    try {
      profiles = await prisma.customerProfile.findMany({
        where: { mobile: { in: Array.from(buckets.keys()) } },
        select: { mobile: true, name: true },
      });
    } catch (err) {
      console.warn("CustomerProfile lookup skipped — table not available yet:", err);
    }
  }
  const manualNames = new Map<string, string>(profiles.map((p) => [p.mobile, p.name]));

  return Array.from(buckets.values()).map((b) => ({
    mobile: b.mobile,
    name: manualNames.get(b.mobile) ?? b.name,
    nameIsManual: manualNames.has(b.mobile),
    email: b.email,
    bookingsCount: b.bookingsCount,
    competitionsCount: b.competitionsCount,
    walkInsCount: b.walkInsCount,
    companyDataCount: b.companyDataCount,
    totalActivity: b.bookingsCount + b.competitionsCount + b.walkInsCount + b.companyDataCount,
    distinctEvents: b.events.size,
    firstSeenAt: b.firstSeenAt,
    lastActivityAt: b.lastActivityAt,
    sources: Array.from(b.sources),
    companyDataSourceNames: Array.from(b.companyDataSourceNames),
    companyDataSourceName: b.companyDataSourceName,
  }));
}

/** Search + sort, applied to the already-grouped rows (a "customer" search
 *  is about finding a person, not one activity row — so unlike the other
 *  three tabs' `q`, this runs after grouping rather than as a DB filter). */
export function filterAndSortCustomerMasterRows(
  rows: CustomerMasterRow[],
  opts: { q: string | null; sort: "recent" | "active" }
): CustomerMasterRow[] {
  let list = rows;
  if (opts.q) {
    const q = opts.q.toLowerCase();
    list = list.filter((r) => r.name.toLowerCase().includes(q) || r.mobile.includes(opts.q!));
  }
  return [...list].sort((a, b) =>
    opts.sort === "active" ? b.totalActivity - a.totalActivity : b.lastActivityAt.getTime() - a.lastActivityAt.getTime()
  );
}

/** Distinct Source Name values across every CompanyContact row, for the
 *  Customer Master (and Company Data) "Every Source Name" filter dropdown —
 *  same shape/reasoning as buildCompanyContactsWhere's eventName options in
 *  lib/master-data.ts: these are free text typed into a spreadsheet or the
 *  Import Existing Data panel, not a fixed enum, so the options come from
 *  the data itself. */
export async function getDistinctCompanyDataSourceNames(): Promise<string[]> {
  const rows = await prisma.companyContact.findMany({
    where: { sourceName: { not: null } },
    distinct: ["sourceName"],
    select: { sourceName: true },
    orderBy: { sourceName: "asc" },
    take: 200,
  });
  return rows.map((r) => r.sourceName).filter((n): n is string => !!n);
}

export type CustomerActivityDetail = {
  mobile: string;
  name: string;
  email: string | null;
  bookings: {
    id: string;
    eventName: string;
    eventCode: string;
    ticketTypeName: string;
    quantity: number;
    totalPaise: number;
    status: string;
    createdAt: Date;
    paidAt: Date | null;
  }[];
  competitions: {
    id: string;
    eventName: string;
    eventCode: string;
    competitionType: string | null;
    status: string;
    createdAt: Date;
  }[];
  walkIns: {
    id: string;
    eventName: string;
    eventCode: string;
    notes: string | null;
    collectedByName: string | null;
    createdAt: Date;
  }[];
  companyData: {
    id: string;
    eventName: string | null;
    sourceName: string | null;
    notes: string | null;
    createdAt: Date;
  }[];
};

/**
 * One customer's full activity — everything Customer Master's row for this
 * mobile is aggregated from, but un-aggregated: every event they've booked
 * or entered, every ticket purchased, every walk-in and Company Data row.
 * Backs the Activity popup (click a Customer Master row's Activity cell)
 * and its Download export
 * (app/api/admin/master-data/customers/[mobile]/export/route.ts) — same
 * query, so the popup and the file it downloads can never disagree.
 *
 * Deliberately NOT filtered by the list's Event Source/Event/date filters —
 * once you've opened one customer's detail, you want everything about them,
 * not the same slice the list happened to be showing.
 */
export async function getCustomerActivityDetail(mobile: string): Promise<CustomerActivityDetail | null> {
  const [orders, participants, walkIns, companyContacts, profile] = await Promise.all([
    prisma.order.findMany({
      where: { buyerMobile: mobile },
      orderBy: { createdAt: "desc" },
      include: {
        campaign: { select: { name: true, code: true } },
        ticketPhase: { include: { ticketType: { select: { name: true } } } },
      },
    }),
    prisma.participant.findMany({
      where: { mobile },
      orderBy: { createdAt: "desc" },
      // Participant itself has no status column — IN_PROGRESS/SUBMITTED
      // lives on the related Attempt (participant.attempt?.status), same
      // as buildCompetitionsWhere in lib/master-data.ts reads it. A
      // Participant row can exist with no Attempt yet (created but never
      // started), so this is optional.
      include: {
        campaign: { select: { name: true, code: true, type: true } },
        attempt: { select: { status: true } },
      },
    }),
    prisma.walkIn.findMany({
      where: { mobile },
      orderBy: { createdAt: "desc" },
      include: { campaign: { select: { name: true, code: true } } },
    }),
    prisma.companyContact.findMany({
      where: { mobile },
      orderBy: { createdAt: "desc" },
    }),
    prisma.customerProfile.findUnique({ where: { mobile } }).catch(() => null),
  ]);

  if (!orders.length && !participants.length && !walkIns.length && !companyContacts.length) {
    return null;
  }

  // Same latest-wins derivation as buildCustomerMasterRows, run over just
  // this one customer's rows.
  let name = "";
  let nameAt = new Date(0);
  let email: string | null = null;
  let emailAt = new Date(0);
  const consider = (candidateName: string, at: Date) => {
    if (candidateName && (!name || at > nameAt)) {
      name = candidateName;
      nameAt = at;
    }
  };
  for (const o of orders) {
    consider(o.buyerName, o.createdAt);
    if (o.buyerEmail && o.createdAt > emailAt) {
      email = o.buyerEmail;
      emailAt = o.createdAt;
    }
  }
  for (const p of participants) consider(p.fullName, p.createdAt);
  for (const w of walkIns) consider(w.fullName, w.createdAt);
  for (const c of companyContacts) consider(c.fullName, c.createdAt);
  if (profile?.name) name = profile.name;

  return {
    mobile,
    name: name || "Unnamed",
    email,
    bookings: orders.map((o) => ({
      id: o.id,
      eventName: o.campaign.name,
      eventCode: o.campaign.code,
      ticketTypeName: o.ticketPhase.ticketType.name,
      quantity: o.quantity,
      totalPaise: o.totalPaise,
      status: o.status,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
    })),
    competitions: participants.map((p) => ({
      id: p.id,
      eventName: p.campaign.name,
      eventCode: p.campaign.code,
      competitionType: p.campaign.type,
      // "IN_PROGRESS" until an Attempt exists at all, matching Attempt's
      // own default status for a just-started one.
      status: p.attempt?.status ?? "IN_PROGRESS",
      createdAt: p.createdAt,
    })),
    walkIns: walkIns.map((w) => ({
      id: w.id,
      eventName: w.campaign.name,
      eventCode: w.campaign.code,
      notes: w.notes,
      collectedByName: w.collectedByName,
      createdAt: w.createdAt,
    })),
    companyData: companyContacts.map((c) => ({
      id: c.id,
      eventName: c.eventName,
      sourceName: c.sourceName,
      notes: c.notes,
      createdAt: c.createdAt,
    })),
  };
}
