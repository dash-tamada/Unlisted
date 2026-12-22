"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { EventRow } from "@/components/public/EventRow";
import { StorefrontEvent } from "@/components/public/EventCard";
import { Footer } from "@/components/public/Footer";
import { VIBE_LABELS } from "@/lib/vibes";
import { cn } from "@/lib/cn";

/** Client half of /events — same search-filtering pattern as the homepage,
 *  but every matching event renders in a full grid (no horizontal scroll,
 *  no "See All" toggle) since the whole point of this page is seeing
 *  everything at once. */
export function AllEventsClient({
  live,
  upcoming,
  past,
}: {
  live: StorefrontEvent[];
  upcoming: StorefrontEvent[];
  past: StorefrontEvent[];
}) {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");
  // Set from the homepage's "Browse by Vibe" tiles — independent of the
  // text search box above, and matched against a campaign's own category
  // field (set by the organizer). Cleared client-side, no reload needed.
  const [category, setCategory] = useState(searchParams.get("category") || "");

  // Live and Upcoming render as one combined section — no separate "Live
  // Events" row — with anything currently happening listed first since
  // it's the most time-sensitive.
  const upcomingCombined = useMemo(() => [...live, ...upcoming], [live, upcoming]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const categoryNeedle = category.trim().toLowerCase();
    function filter(list: StorefrontEvent[]) {
      let result = list;
      if (categoryNeedle) {
        result = result.filter((e) => e.category?.toLowerCase() === categoryNeedle);
      }
      if (needle) {
        result = result.filter((e) =>
          [e.name, e.organizerName, e.subtitle].some((v) => v?.toLowerCase().includes(needle))
        );
      }
      return result;
    }
    return { upcoming: filter(upcomingCombined), past: filter(past) };
  }, [upcomingCombined, past, query, category]);

  const nothingFound = matches.upcoming.length === 0 && matches.past.length === 0;

  return (
    <>
      <StorefrontHeader query={query} onQueryChange={setQuery} />

      <div className="mx-auto w-full max-w-7xl px-4 pt-10 sm:px-6 sm:pt-20">
        <h1 className="page-title statement pb-2 !leading-[1.05] text-[4rem] text-on-surface sm:text-[clamp(6rem,13vw,12rem)]">
          <span>all events</span>
        </h1>
        <p className="page-rise mt-2 font-ui text-body-md text-on-surface-variant">
          Everything live or coming up on UNLISTEDD.
        </p>
      </div>

      {/* Stays with you down the page, tucked under the header whenever the
          header is showing. */}
      <div className="filter-bar mt-8 border-y border-glass-stroke bg-background">
        <div
          role="group"
          aria-label="Filter by vibe"
          className="mx-auto flex w-full max-w-7xl gap-2 overflow-x-auto px-4 py-3 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {["", ...VIBE_LABELS].map((v) => {
            const on = category.toLowerCase() === v.toLowerCase();
            return (
              <button
                key={v || "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setCategory(v)}
                className={cn(
                  "h-11 shrink-0 rounded-sm border px-5 font-ui text-label-md transition-colors duration-quick",
                  on
                    ? "border-primary bg-primary text-on-primary"
                    : "border-glass-stroke text-on-surface-variant hover:border-primary hover:text-primary"
                )}
              >
                {v || "Everything"}
              </button>
            );
          })}
        </div>
      </div>

      {nothingFound ? (
        <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
          <p className="font-body-md text-body-md text-on-surface-variant">
            {category
              ? `No events tagged "${category}" right now — check back soon.`
              : query
                ? `No events match "${query}".`
                : "No events are live or upcoming right now — check back soon."}
          </p>
        </div>
      ) : (
        <>
          <EventRow key={`up-${category}`} title="Upcoming Events" events={matches.upcoming} variant="upcoming" forceGrid />
          <EventRow key={`past-${category}`} title="Past Events" events={matches.past} variant="past" forceGrid />
        </>
      )}

      <Footer />
    </>
  );
}
