import { prisma } from "@/lib/prisma";
import type { StorefrontEvent } from "@/components/public/EventCard";
import { EVENTS_ONLY } from "@/lib/activity-scope";
import { eventPhotoAccessWindow } from "@/lib/fotoowl-shared";

export type StorefrontLocation = { name: string; address: string | null };

export type StorefrontCampaigns = {
  live: StorefrontEvent[];
  upcoming: StorefrontEvent[];
  past: StorefrontEvent[];
  // Distinct ASBL properties in use across these campaigns, for the
  // header's location selector — one entry per unique propertyLocationName
  // (first non-null address wins if the same name was ever entered with
  // different address text). Empty until admins start tagging campaigns.
  locations: StorefrontLocation[];
};

// Public storefront homepage feed — a currently LIVE campaign is bucketed by
// its own startDate/endDate relative to now into "live", "upcoming", or
// "past". A campaign that was toggled back to DRAFT after having gone live
// at least once (goLiveAt set) is unconditionally treated as "past" — it's
// been unpublished/wrapped up, not something to advertise as live or
// upcoming, but it should still show up as a completed event rather than
// disappearing entirely. A campaign that has never gone live (goLiveAt
// null) is excluded — it was never public. This is a display-only
// distinction; nothing here writes to the database.
//
// Shared between the /api/public/campaigns route (JSON API) and the
// storefront homepage Server Component (direct call, no HTTP round trip —
// this is what lets the homepage render events on first paint instead of
// showing a client-side "Loading events…" flash).
export async function getStorefrontCampaigns(): Promise<StorefrontCampaigns> {
  const campaigns = await prisma.campaign.findMany({
    // ...EVENTS_ONLY: a standalone On Ground Activity is a Campaign row
    // with no event identity — it must never surface on the storefront.
    // storefrontVisible: the admin's explicit hide switch.
    where: { goLiveAt: { not: null }, storefrontVisible: true, ...EVENTS_ONLY },
    orderBy: { goLiveAt: "desc" },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      category: true,
      venue: true,
      propertyLocationName: true,
      propertyLocationAddress: true,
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
      fotoowlEventId: true,
      cancelledAt: true,
    },
  });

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
    if (isPast) {
      past.push(c);
    } else if (startsInFuture) {
      upcoming.push(c);
    } else {
      live.push(c);
    }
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
    // Storefront card image — the dedicated event banner if the admin set
    // one, falling back to the landing screen media so cards still show
    // something for campaigns configured before eventBannerUrl existed.
    imageUrl: c.eventBannerUrl || c.landingMediaUrl || c.logoUrl,
    // Homepage Spotlight hero image — dedicated field so it can be a clean
    // photo without baked-in title text, distinct from the events-grid
    // imageUrl above. Falls back through the same chain when unset.
    spotlightImageUrl: c.spotlightImageUrl || c.eventBannerUrl || c.landingMediaUrl || c.logoUrl,
    startDate: c.startDate ? c.startDate.toISOString() : null,
    endDate: c.endDate ? c.endDate.toISOString() : null,
    isPaid: c.isPaid,
    priceAmount: c.priceAmount,
    photoSearchAvailable: !!c.fotoowlEventId && !c.cancelledAt && eventPhotoAccessWindow(c, now).open,
  });

  const locations = new Map<string, StorefrontLocation>();
  for (const c of campaigns) {
    const name = c.propertyLocationName?.trim();
    if (!name || locations.has(name)) continue;
    locations.set(name, { name, address: c.propertyLocationAddress?.trim() || null });
  }

  return {
    live: live.map(toCard),
    upcoming: upcoming.map(toCard),
    past: past.map(toCard),
    locations: Array.from(locations.values()),
  };
}
