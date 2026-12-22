"use client";

import { useMemo, useState } from "react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { AdCarousel } from "@/components/public/AdCarousel";
import type { StorefrontAd, SocialLinks } from "@/lib/storefront-chrome";
import { DoorHero } from "@/components/public/DoorHero";
import { SpotlightStack } from "@/components/public/SpotlightStack";
import { Manifesto } from "@/components/public/Manifesto";
import { CalendarCorridor } from "@/components/public/CalendarCorridor";
import { EventRail } from "@/components/public/EventRail";
import { EventCard, StorefrontEvent } from "@/components/public/EventCard";
import { BrowseByVibe } from "@/components/public/BrowseByVibe";
import { Footer } from "@/components/public/Footer";
import { MobileTabBar } from "@/components/public/MobileTabBar";
import type { StorefrontLocation } from "@/lib/public-campaigns";

/** Client half of the storefront homepage — search and location filtering.
 *  The event lists arrive pre-loaded as props from the Server Component
 *  (app/page.tsx), so there's no client fetch and no loading flash: real
 *  content is there on first paint. */
export function StorefrontHome({
  live,
  upcoming,
  past,
  locations,
  topAds,
  afterBrowseAds,
  social,
}: {
  live: StorefrontEvent[];
  upcoming: StorefrontEvent[];
  past: StorefrontEvent[];
  locations: StorefrontLocation[];
  // Server-fetched storefront chrome (see lib/storefront-chrome.ts) so the ad
  // banners and footer render from the initial HTML instead of each firing its
  // own client fetch on mount.
  topAds: StorefrontAd[];
  afterBrowseAds: StorefrontAd[];
  social: SocialLinks;
}) {
  const [query, setQuery] = useState("");
  // null = "all locations" — either nothing is tagged yet, or the visitor
  // hasn't chosen. The header renders this as its default state.
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);

  // Live and upcoming render as one section, with anything happening right
  // now first — it's the most time-sensitive thing on the page.
  const upcomingCombined = useMemo(() => [...live, ...upcoming], [live, upcoming]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    function filter(list: StorefrontEvent[]) {
      let result = list;
      if (selectedLocation) {
        result = result.filter((e) => e.propertyLocationName === selectedLocation);
      }
      if (needle) {
        result = result.filter((e) =>
          [e.name, e.organizerName, e.subtitle].some((v) => v?.toLowerCase().includes(needle))
        );
      }
      return result;
    }
    return { all: filter(upcomingCombined), live: filter(live), upcoming: filter(upcoming), past: filter(past) };
  }, [upcomingCombined, live, upcoming, past, query, selectedLocation]);

  const nothingFound = matches.all.length === 0 && matches.past.length === 0;
  const isSearching = query.trim().length > 0;

  return (
    <>
      <StorefrontHeader
        query={query}
        onQueryChange={setQuery}
        locations={locations}
        selectedLocation={selectedLocation}
        onLocationChange={setSelectedLocation}
      />

      {isSearching ? (
        // While searching, results ARE the page — a full grid straight under
        // the search bar, not a rail. Burying matches beneath the hero and
        // the browse sections (which stay unfiltered) pushed them off screen.
        nothingFound ? (
          <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
            <p className="font-ui text-body-md text-on-surface-variant">
              No events match &ldquo;{query}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
            {matches.all.length > 0 && (
              <SearchGrid title={`Results for "${query}"`} events={matches.all} variant="upcoming" />
            )}
            {matches.past.length > 0 && (
              <SearchGrid title="Past Events" events={matches.past} variant="past" />
            )}
          </div>
        )
      ) : (
        <>
          {matches.all.length > 0 && <DoorHero key={matches.all[0].id} event={matches.all[0]} />}
          <BrowseByVibe />
          <AdCarousel initialAds={topAds} />

          {nothingFound ? (
            <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
              <p className="font-ui text-body-md text-on-surface-variant">
                No events are live right now — check back soon.
              </p>
            </div>
          ) : (
            <>
              {/* Whatever is on right now, or failing that the next few
                  after the event already behind the hero's door. */}
              {matches.live.length > 0 ? (
                <SpotlightStack events={matches.live.slice(0, 4)} eyebrow="Live right now" title="happening now" live />
              ) : (
                <SpotlightStack events={matches.upcoming.slice(1, 5)} eyebrow="Up next" title="in the spotlight" />
              )}
              <Manifesto />
              <CalendarCorridor events={matches.upcoming} />
              <AdCarousel placement="AFTER_BROWSE_VIBE" initialAds={afterBrowseAds} />
              <EventRail eyebrow="From the archive" title="past events" events={matches.past} variant="past" />
            </>
          )}
        </>
      )}

      <Footer initialLinks={social} />

      {/* Reserves the strip the floating tab bar occupies. Without it the
          footer's last row sits permanently underneath the bar. */}
      <div className="h-24 md:hidden" aria-hidden />
      <MobileTabBar />
    </>
  );
}

function SearchGrid({
  title,
  events,
  variant,
}: {
  title: string;
  events: StorefrontEvent[];
  variant: "upcoming" | "past";
}) {
  return (
    <div className="mb-10 last:mb-0">
      <h2 className="statement mb-6 text-[2.25rem] text-on-surface sm:mb-8 sm:text-[3rem]">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {events.map((e) => (
          <EventCard key={e.id} event={e} variant={variant} />
        ))}
      </div>
    </div>
  );
}
