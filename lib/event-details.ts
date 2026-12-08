import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { withTimeout } from "@/lib/with-timeout";
import { syncTicketTypeThrottled, hasBookableTicketing } from "@/lib/ticket-phases";
import { EVENTS_ONLY } from "@/lib/activity-scope";
import { slugifyOrganiserName } from "@/lib/organiser-slug";
import type { StorefrontEvent } from "@/components/public/EventCard";
import type { Campaign, EventPhoto } from "@prisma/client";

const DB_TIMEOUT_MS = 12000;
const DB_TIMEOUT_MESSAGE = "This is taking longer than expected — please try again.";

const DEVICE_COOKIE_NAME = "goi_device";

export type EventDetailsData = {
  campaign: Campaign;
  isPast: boolean;
  interestCount: number;
  existingInterest: boolean;
  eventPhotos: EventPhoto[];
  // Lowest currently-buyable native ticket price for this campaign, or null
  // if it has no native ticket types/phases at all (e.g. uses the external
  // EventDesk embed, or the flat campaign.priceAmount is the only price).
  // Only ever a fallback — the "FROM" price on the details page prefers
  // campaign.priceAmount when the admin has set one directly.
  startingTicketPrice: number | null;
  /** Live totals for the "Organised by" card. Null when the campaign has no
   *  organiserName — there is nothing to aggregate on. */
  organiser: OrganiserStats | null;
  /** Event Partner Analytics — this campaign's OWNING organization's own
   *  Meta Pixel ID (Organization.metaPixelId), if they've set one. Null for
   *  a platform-owned campaign (organizationId null) or a partner who
   *  hasn't configured a pixel. See
   *  components/public/PartnerPixelTracker.tsx. */
  partnerPixelId: string | null;
  /** BUGFIX 2026-09-15: true when this campaign has at least one active
   *  TicketType with an ACTIVE or UPCOMING phase right now — the real
   *  "can this actually be booked" signal, independent of the legacy
   *  `eventRegistrationEnabled` flag. See EventPageContent's use of this
   *  for why the CTA needs it instead of that flag. */
  hasBookableTicketing: boolean;
};

export type OrganiserStats = {
  name: string;
  /** Published events by this organiser, this one included. */
  eventCount: number;
  /** When they first published, for a "hosting since" line. Null if the
   *  earliest row somehow has no goLiveAt. */
  hostingSince: Date | null;
};

/** Lowest price across every currently-ACTIVE ticket phase for this
 *  campaign's active ticket types, falling back to the lowest UPCOMING
 *  phase price if nothing is on sale yet (e.g. before go-live or between
 *  phases) — same source of truth the native checkout widget itself reads
 *  from (app/api/public/campaigns/[code]/tickets/route.ts), so the details
 *  page's "FROM" price and the ticket-selection screen never disagree.
 *  Statuses are synced first so a phase that just started/sold out is
 *  never misreported (same pattern as that route). */
async function getStartingTicketPrice(campaignId: string): Promise<number | null> {
  const ticketTypes = await prisma.ticketType.findMany({
    where: { campaignId, active: true },
    select: { id: true },
  });
  if (ticketTypes.length === 0) return null;

  // R2-13: this backs the public event details page — another
  // every-anonymous-page-load caller — so it's throttled the same way the
  // ticket-listing route is; see syncTicketTypeThrottled's doc comment.
  for (const type of ticketTypes) {
    await syncTicketTypeThrottled(type.id);
  }

  const phases = await prisma.ticketPhase.findMany({
    where: { ticketType: { campaignId, active: true }, status: { in: ["ACTIVE", "UPCOMING"] } },
    select: { price: true, status: true },
  });
  if (phases.length === 0) return null;

  const activePrices = phases.filter((p) => p.status === "ACTIVE").map((p) => p.price);
  const pool = activePrices.length > 0 ? activePrices : phases.map((p) => p.price);
  return Math.min(...pool);
}

/** Shared data-fetch for the event details view — used by both the real
 *  page (app/campaign/[code]/event/page.tsx, for direct visits/refreshes/
 *  shares) and the intercepted modal route (app/@modal/(...)campaign/[code]/
 *  event/page.tsx, for in-app clicks) so the two never drift apart.
 *  Returns null if the campaign doesn't exist or has never gone live. */
export async function getEventDetailsData(code: string): Promise<EventDetailsData | null> {
  const campaign = await withTimeout(
    prisma.campaign.findUnique({ where: { code: code.toUpperCase() } }),
    DB_TIMEOUT_MS,
    DB_TIMEOUT_MESSAGE
  );

  // A campaign is viewable once it's ever gone live (goLiveAt set) — this
  // includes ones later toggled back to DRAFT after wrapping up, which is
  // exactly the "past event, no longer accepting registrations, but people
  // should still be able to see the recap/photos" case. Only a campaign
  // that was never published is truly unavailable.
  if (!campaign || !campaign.goLiveAt) return null;

  // Admin hid this event from the storefront — its public page is unavailable
  // too (the chosen "fully hide" behaviour). Existing tickets/passes still
  // work via their own token-based routes, which don't go through here.
  if (!campaign.storefrontVisible) return null;

  // Same "past" definition used by the storefront's Live/Upcoming/Past
  // buckets (lib/public-campaigns.ts) — unpublished-after-going-live, or
  // still LIVE but its own end date has already passed.
  const isPast = campaign.status !== "LIVE" || (campaign.endDate ? campaign.endDate.getTime() < Date.now() : false);

  const deviceId = cookies().get(DEVICE_COOKIE_NAME)?.value || null;
  // Only worth the extra queries when the campaign is paid but hasn't had a
  // flat priceAmount set directly — that's the only case the details page
  // actually needs a fallback for.
  const needsStartingPrice = campaign.isPaid && campaign.priceAmount == null;
  const [interestCount, existingInterest, eventPhotos, startingTicketPrice, hasBookableTicketingResult] =
    await withTimeout(
      Promise.all([
        prisma.eventInterest.count({ where: { campaignId: campaign.id } }),
        deviceId
          ? prisma.eventInterest.findUnique({
              where: { campaignId_deviceId: { campaignId: campaign.id, deviceId } },
            })
          : null,
        isPast ? prisma.eventPhoto.findMany({ where: { campaignId: campaign.id }, orderBy: { createdAt: "desc" } }) : [],
        needsStartingPrice ? getStartingTicketPrice(campaign.id) : Promise.resolve(null),
        // BUGFIX 2026-09-15: only worth checking for a live, not-yet-ended
        // event — a past event never needs its CTA re-evaluated.
        isPast ? Promise.resolve(false) : hasBookableTicketing(campaign.id),
      ]),
      DB_TIMEOUT_MS,
      DB_TIMEOUT_MESSAGE
    );

  // Event Partner Analytics — only worth a query when this campaign
  // actually belongs to a partner org at all; a platform-owned campaign
  // (organizationId null, the majority) skips it entirely.
  const partnerPixelId = campaign.organizationId
    ? (
        await prisma.organization.findUnique({
          where: { id: campaign.organizationId },
          select: { metaPixelId: true },
        })
      )?.metaPixelId ?? null
    : null;

  // Counted live rather than stored on the campaign: a denormalised total
  // would go stale the moment the organiser publishes anything else, and
  // this is two cheap indexed reads on a page that is already doing four.
  let organiser: OrganiserStats | null = null;
  if (campaign.organizerName) {
    const [eventCount, earliest] = await Promise.all([
      prisma.campaign.count({
        where: { organizerName: campaign.organizerName, goLiveAt: { not: null }, storefrontVisible: true, deletedAt: null },
      }),
      prisma.campaign.findFirst({
        where: { organizerName: campaign.organizerName, goLiveAt: { not: null }, storefrontVisible: true, deletedAt: null },
        orderBy: { goLiveAt: "asc" },
        select: { goLiveAt: true },
      }),
    ]);
    organiser = {
      name: campaign.organizerName,
      eventCount,
      hostingSince: earliest?.goLiveAt ?? null,
    };
  }

  return {
    campaign,
    isPast,
    interestCount,
    existingInterest: !!existingInterest,
    eventPhotos,
    startingTicketPrice,
    organiser,
    partnerPixelId,
    hasBookableTicketing: hasBookableTicketingResult,
  };
}

export type OrganiserPageData = {
  organiser: OrganiserStats;
  /** Banner image for the profile page header. There's no dedicated
   *  organiser-level image field (see this function's own comment on why
   *  there's no separate Organiser table) — this is simply the first image
   *  already set on any of the organiser's own campaigns, most-recently-
   *  published one first, the same images admins already upload today via
   *  the event banner/spotlight fields. Null when none of their campaigns
   *  has any image set at all, in which case the page falls back to the
   *  same brand gradient card/EventCard already use for a missing image. */
  bannerUrl: string | null;
  /** Short line under the organiser's name — reuses the most-recently-
   *  published campaign's own `subtitle` field (already admin-editable
   *  today) rather than inventing a separate organiser-bio field. Null if
   *  none of their campaigns has a subtitle set. */
  tagline: string | null;
  live: StorefrontEvent[];
  upcoming: StorefrontEvent[];
  past: StorefrontEvent[];
};

/** Data for the public "organiser profile" page (app/[organiserSlug]/page.tsx,
 *  reached by tapping the "Organised by" card on an event's details page —
 *  every other event this same organiser has ever published, split into
 *  Upcoming (LIVE or not-yet-started) and Past using the exact same
 *  live/upcoming/past rule lib/public-campaigns.ts#getStorefrontCampaigns
 *  applies for the homepage, just pre-filtered to one organiser's campaigns
 *  instead of every campaign on the platform.
 *
 *  organizerName is a free-text field on Campaign, not a stable id/slug —
 *  there is no separate Organiser table/slug column — so the URL carries a
 *  gapless lowercase slug (lib/organiser-slug.ts, e.g. "tamadamedia" for
 *  "Tamada Media") instead of the raw name. Resolving it back to a real
 *  organizerName means slugifying every distinct organiser name and
 *  matching against that first — a second, larger query only when this
 *  route is hit, not on every event-details page load. Returns null when
 *  no organizer's slug matches (a stale/bad link) or no campaign under the
 *  resolved name has ever gone live. */
export async function getOrganiserPageData(slug: string): Promise<OrganiserPageData | null> {
  const distinctOrganisers = await prisma.campaign.findMany({
    where: { organizerName: { not: null }, goLiveAt: { not: null }, storefrontVisible: true, ...EVENTS_ONLY },
    select: { organizerName: true },
    distinct: ["organizerName"],
  });
  const name = distinctOrganisers.find((c) => slugifyOrganiserName(c.organizerName!) === slug)?.organizerName;
  if (!name) return null;

  const campaigns = await prisma.campaign.findMany({
    where: { organizerName: name, goLiveAt: { not: null }, storefrontVisible: true, ...EVENTS_ONLY },
    orderBy: { goLiveAt: "desc" },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      category: true,
      venue: true,
      propertyLocationName: true,
      subtitle: true,
      organizerName: true,
      eventBannerUrl: true,
      spotlightImageUrl: true,
      logoUrl: true,
      landingMediaUrl: true,
      startDate: true,
      endDate: true,
      goLiveAt: true,
      isPaid: true,
      priceAmount: true,
    },
  });

  if (campaigns.length === 0) return null;

  const now = Date.now();
  const live: typeof campaigns = [];
  const upcoming: typeof campaigns = [];
  const past: typeof campaigns = [];

  for (const c of campaigns) {
    if (c.status !== "LIVE") {
      // Was live at some point, now unpublished — show as a wrapped-up event.
      past.push(c);
      continue;
    }
    const startsInFuture = c.startDate ? new Date(c.startDate).getTime() > now : false;
    const isPast = c.endDate ? new Date(c.endDate).getTime() < now : false;
    if (isPast) past.push(c);
    else if (startsInFuture) upcoming.push(c);
    else live.push(c);
  }

  const toCard = (c: (typeof campaigns)[number]): StorefrontEvent => ({
    id: c.id,
    name: c.name,
    code: c.code,
    category: c.category,
    venue: c.venue,
    propertyLocationName: c.propertyLocationName,
    subtitle: c.subtitle,
    organizerName: c.organizerName,
    imageUrl: c.eventBannerUrl || c.landingMediaUrl || c.logoUrl,
    spotlightImageUrl: c.spotlightImageUrl || c.eventBannerUrl || c.landingMediaUrl || c.logoUrl,
    startDate: c.startDate ? c.startDate.toISOString() : null,
    endDate: c.endDate ? c.endDate.toISOString() : null,
    isPaid: c.isPaid,
    priceAmount: c.priceAmount,
  });

  // Earliest goLiveAt across every campaign by this organiser — same
  // "hosting since" figure as the aggregation above, computed here too
  // since this query is scoped/sorted differently (desc, for the lists)
  // than that one would need.
  const hostingSince = campaigns.reduce<Date | null>(
    (earliest, c) => (c.goLiveAt && (!earliest || c.goLiveAt < earliest) ? c.goLiveAt : earliest),
    null
  );

  // `campaigns` is already ordered goLiveAt desc, so the first match here is
  // this organiser's most recently published image/subtitle — the most
  // current branding to show if they've used different art across events.
  const bannerSource = campaigns.find((c) => c.eventBannerUrl || c.spotlightImageUrl || c.landingMediaUrl || c.logoUrl);
  const bannerUrl = bannerSource
    ? bannerSource.eventBannerUrl || bannerSource.spotlightImageUrl || bannerSource.landingMediaUrl || bannerSource.logoUrl
    : null;
  const tagline = campaigns.find((c) => c.subtitle?.trim())?.subtitle?.trim() || null;

  return {
    organiser: { name, eventCount: campaigns.length, hostingSince },
    bannerUrl,
    tagline,
    live: live.map(toCard),
    upcoming: upcoming.map(toCard),
    past: past.map(toCard),
  };
}
