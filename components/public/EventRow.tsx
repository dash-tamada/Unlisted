"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, ChevronDown, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { EventCard, StorefrontEvent, EventCardVariant } from "./EventCard";

const ACCENT_TEXT: Record<EventCardVariant, string> = {
  live: "text-primary",
  upcoming: "text-primary",
  past: "text-on-surface-variant",
};

export function EventRow({
  title,
  events,
  variant = "upcoming",
  viewAllHref,
  forceGrid = false,
}: {
  title: string;
  events: StorefrontEvent[];
  variant?: EventCardVariant;
  viewAllHref?: string;
  forceGrid?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (events.length === 0) return null;

  const accentText = ACCENT_TEXT[variant];

  return (
    <section className="w-full">
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-14">
        <div data-reveal="heading" suppressHydrationWarning className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-2 sm:mb-6">
          <h2 className="statement truncate pb-1 !leading-[1.15] text-[2.25rem] text-on-surface sm:text-[3.5rem]">
            <span className="reveal-up inline-block">{title}</span>
          </h2>

          {!forceGrid &&
            (viewAllHref ? (
              <Link
                href={viewAllHref}
                className={cn("flex shrink-0 items-center gap-1 text-sm font-medium hover:underline", accentText)}
              >
                View all events <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              events.length > 4 && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className={cn("flex shrink-0 items-center gap-1 text-sm font-medium hover:underline sm:hidden", accentText)}
                >
                  {expanded ? "Show less" : "See All"}
                  {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              )
            ))}
        </div>

        {/* Desktop always shows a static wrapping grid (matches the
            reference's "Featured events" layout) — no scroll, no See All
            toggle needed since everything's already visible. Mobile keeps
            the horizontal scroll row with its own expand-to-grid toggle,
            since a wrapping grid of many cards would make the phone screen
            very long to scroll through. */}
        <div className="hidden sm:grid sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {events.map((e) => (
            <EventCard key={e.id} event={e} variant={variant} />
          ))}
        </div>

        <div className="sm:hidden">
          {expanded || forceGrid ? (
            <div className="grid grid-cols-2 gap-3">
              {events.map((e) => (
                <EventCard key={e.id} event={e} variant={variant} />
              ))}
            </div>
          ) : (
            <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {events.map((e) => (
                <div key={e.id} className="w-[190px] shrink-0">
                  <EventCard event={e} variant={variant} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
