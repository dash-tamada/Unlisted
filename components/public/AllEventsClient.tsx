"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { EventRow } from "@/components/public/EventRow";
import { StorefrontEvent } from "@/components/public/EventCard";
import { Footer } from "@/components/public/Footer";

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

      <div className="mx-auto w-full max-w-5xl px-4 pt-7 sm:px-6 sm:pt-9">
        <p className="eyebrow flex items-center gap-3 text-primary">
          <span aria-hidden className="h-px w-6 bg-primary/70" />
          Unlistedd
        </p>
        <h1 className="statement mt-3 pb-1 !leading-[1.1] text-[2.75rem] text-on-surface sm:text-[4rem]">all events</h1>
        <p className="mt-2 font-ui text-body-sm text-on-surface-variant">Everything live or coming up on UNLISTEDD.</p>

        {category && (
          <button
            onClick={() => setCategory("")}
            className="mt-4 flex items-center gap-1.5 rounded-full bg-primary-container/15 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary-container/25"
          >
            {category} <X className="h-3.5 w-3.5" />
          </button>
        )}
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
          <EventRow title="Upcoming Events" events={matches.upcoming} variant="upcoming" forceGrid />
          <EventRow title="Past Events" events={matches.past} variant="past" forceGrid />
        </>
      )}

      <Footer />
    </>
  );
}
