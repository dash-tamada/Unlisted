"use client";

import { type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useScene } from "@/components/motion/scene";
import { EventCard, type StorefrontEvent } from "./EventCard";
import { EventRail } from "./EventRail";

/** Below this many events the row fits on a wide screen, and there is nothing
 *  to walk past. */
const MIN_EVENTS = 5;

/**
 * The calendar as a corridor: on larger screens the section pins and scrolling
 * down walks you sideways past every upcoming event, one pixel along for each
 * pixel scrolled. Its length is worked out in CSS from the number of events
 * (app/motion.css), so nothing is measured and nothing jumps on load.
 *
 * Phones get the swipeable rail instead, where sideways is a thumb's natural
 * movement, and so does anyone who asked for reduced motion.
 */
export function CalendarCorridor({ events }: { events: StorefrontEvent[] }) {
  const ref = useScene<HTMLElement>(
    "pin",
    (el) => {
      const track = el.querySelector<HTMLElement>(".corridor__track");
      const line = el.querySelector<HTMLElement>(".corridor__line");
      const travel = el.offsetHeight - window.innerHeight;
      return (p) => {
        if (track) track.style.transform = `translate3d(${(-p * travel).toFixed(1)}px,0,0)`;
        if (line) line.style.transform = `scaleX(${p.toFixed(4)})`;
      };
    },
    0
  );
  const rail = (
    <EventRail eyebrow="On the calendar" title="upcoming" events={events} variant="upcoming" viewAllHref="/events" />
  );
  if (events.length < MIN_EVENTS) return rail;

  // The browser cannot scroll a transformed track to a focused card, so
  // tabbing moves the page to the point where that card is in view.
  function onFocus(e: React.FocusEvent<HTMLElement>) {
    const section = ref.current;
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-card]");
    if (!section || !card || !(e.target as HTMLElement).matches(":focus-visible")) return;
    const travel = section.offsetHeight - window.innerHeight;
    const x = Math.min(travel, Math.max(0, card.offsetLeft - window.innerWidth * 0.3));
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY + x });
  }

  return (
    <>
      <div className="corridor-rail">{rail}</div>
      <section
        ref={ref}
        className="corridor"
        style={{ "--count": events.length } as CSSProperties}
        aria-label="Upcoming events"
        onFocus={onFocus}
      >
        <div className="corridor__stage">
          <div className="corridor__track">
            <div className="corridor__head">
              <p className="eyebrow text-primary">On the calendar</p>
              <h2 className="statement mt-4 text-[clamp(3.5rem,6vw,5.75rem)] text-on-surface">
                keep
                <br />
                walking
              </h2>
              <Link
                href="/events"
                className="eyebrow group mt-8 inline-flex items-center gap-3 !tracking-[0.25em] text-on-surface-variant transition-colors hover:text-primary"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
            {events.map((event) => (
              <div key={event.id} data-card className="corridor__card">
                <EventCard event={event} variant="upcoming" />
              </div>
            ))}
          </div>
          <div className="corridor__line" aria-hidden />
        </div>
      </section>
    </>
  );
}