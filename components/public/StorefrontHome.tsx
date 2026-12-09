"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { UnlisteddSymbol } from "@/components/brand/UnlisteddLogo";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { AdCarousel } from "@/components/public/AdCarousel";
import type { StorefrontAd, SocialLinks } from "@/lib/storefront-chrome";
import { HeroCarousel } from "@/components/public/HeroCarousel";
import { SpotlightCarousel } from "@/components/public/SpotlightCarousel";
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
    return { upcoming: filter(upcomingCombined), past: filter(past) };
  }, [upcomingCombined, past, query, selectedLocation]);

  const nothingFound = matches.upcoming.length === 0 && matches.past.length === 0;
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
            {matches.upcoming.length > 0 && (
              <SearchGrid title={`Results for "${query}"`} events={matches.upcoming} variant="upcoming" />
            )}
            {matches.past.length > 0 && (
              <SearchGrid title="Past Events" events={matches.past} variant="past" />
            )}
          </div>
        )
      ) : (
        <>
          {/* Order flips at the md breakpoint. On a phone the category grid
              comes first, directly under the search bar, so the very first
              thing a visitor sees is a way to narrow down — a full-bleed
              hero eats the whole screen and answers no question. On desktop
              there is room for both above the fold, and the hero leads. */}
          <div className="flex flex-col">
            <div className="order-2 md:order-1">
              {/* Phones only. On desktop the hero is the first thing on the
                  page and needs no label; on a phone it now follows the
                  category grid, so without a heading it reads as an
                  unexplained slab of artwork rather than a section. */}
              <div className="mx-auto w-full max-w-5xl px-4 pb-4 pt-4 md:hidden">
                <p className="eyebrow flex items-center gap-3 text-primary">
                  <span aria-hidden className="h-px w-6 bg-primary/70" />
                  This week
                </p>
                <h2 className="statement mt-3 text-[2.25rem] text-on-surface">in the spotlight</h2>
              </div>

              {/* Two components, not one responsive one — see
                  SpotlightCarousel's header for why. Only one is ever
                  mounted at a given width, so the desktop hero's warped
                  ambient layers cost a phone nothing. */}
              <SpotlightCarousel events={upcomingCombined} />
              <div className="hidden md:block">
                <HeroCarousel events={upcomingCombined} />
              </div>
            </div>
            <div className="order-1 md:order-2">
              <BrowseByVibe />
            </div>
          </div>
          <AdCarousel initialAds={topAds} />

          {nothingFound ? (
            <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
              <p className="font-ui text-body-md text-on-surface-variant">
                No events are live right now — check back soon.
              </p>
            </div>
          ) : (
            <>
              <EventRail eyebrow="Live right now" title="happening now" events={live} variant="live" viewAllHref="/events" />
              <Manifesto />
              <EventRail eyebrow="On the calendar" title="upcoming" events={upcoming} variant="upcoming" viewAllHref="/events" />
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

/** Brand statement band — the brand book's voice in one beat between the
 *  rails: a ruled frame, the maze symbol, and the tagline set large in thin
 *  lowercase Outfit. */
function Manifesto() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="relative overflow-hidden rounded-card border border-glass-stroke bg-surface-container-low/60 px-6 py-12 sm:px-14 sm:py-16">
        <UnlisteddSymbol
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-10 h-[130%] w-auto text-primary opacity-[0.06]"
        />
        <p className="eyebrow relative text-primary">The invitation</p>
        <p className="statement relative mt-5 text-[2.75rem] text-on-surface sm:text-[4.5rem]">
          not on any list.
          <br />
          <span className="text-primary">worth finding.</span>
        </p>
        <p className="relative mt-6 max-w-lg font-ui text-body-sm leading-relaxed text-on-surface-variant">
          Considered evenings, hidden rooms and people worth meeting. UNLISTEDD is a home for meaningful offline
          experiences — the journey is part of the appeal.
        </p>
        <Link
          href="/events"
          className="eyebrow relative mt-8 inline-flex items-center gap-3 !tracking-[0.3em] text-primary transition-colors duration-quick hover:text-on-surface"
        >
          <span aria-hidden className="h-px w-8 bg-current" />
          Find your way in
        </Link>
      </div>
    </section>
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
