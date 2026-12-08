"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { useReveal } from "@/lib/use-reveal";
import { EventCard, StorefrontEvent, EventCardVariant } from "./EventCard";

/**
 * Snapping horizontal rail of event cards.
 *
 * The arrows scroll by a viewport-width at a time rather than a fixed card
 * count, so one click always advances by exactly what you can see — a fixed
 * "3 cards" step overshoots on a phone and undershoots on a wide monitor.
 *
 * Edge fades are driven by real scroll position, not left permanently on:
 * a gradient over the last card when there is nothing more to scroll to
 * reads as content being cut off.
 *
 * The rail also advances on its own — see the autoplay effect below for the
 * several conditions under which it does not.
 */

/** How long a rail rests before sliding to the next page of cards. Long
 *  enough to read two or three titles — a shorter beat turns a browse into
 *  a slideshow you have to fight. */
const AUTOPLAY_MS = 5000;

export function EventRail({
  title,
  events,
  variant = "upcoming",
  viewAllHref,
}: {
  title: string;
  events: StorefrontEvent[];
  variant?: EventCardVariant;
  viewAllHref?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const { ref: revealRef, revealed } = useReveal<HTMLElement>();
  // Set while the visitor is touching or hovering the rail. A ref, not
  // state, so pausing never re-renders a row of cards mid-scroll.
  const pausedRef = useRef(false);

  function syncEdges() {
    const el = scrollerRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 2);
    // The 2px slack absorbs sub-pixel rounding at fractional zoom levels,
    // where scrollLeft never quite reaches scrollWidth - clientWidth and the
    // right arrow would stay enabled forever.
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  }

  useEffect(() => {
    syncEdges();
    const el = scrollerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(syncEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, [events.length]);

  function scrollByPage(direction: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.9, behavior: "smooth" });
  }

  /**
   * Gentle auto-advance, with more conditions attached than the feature
   * itself is worth — because an auto-scrolling rail is only pleasant when
   * it knows when to stop.
   *
   * It pauses while a pointer is over the rail, while a finger is on it,
   * while the tab is in the background, and whenever the rail is not
   * actually on screen. That last one matters most: three rails all
   * advancing in a page nobody has scrolled to yet is three timers and
   * three repaints a second for motion no one will ever see.
   *
   * At the end it returns to the start rather than reversing. A rail that
   * ping-pongs reads as indecision, and going home makes it obvious the
   * thing loops rather than wanders.
   */
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || events.length <= 2) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    let onScreen = false;
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting), { threshold: 0.35 });
    io.observe(el);

    const timer = setInterval(() => {
      if (pausedRef.current || !onScreen || document.hidden) return;
      const atRightEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      el.scrollTo({ left: atRightEnd ? 0 : el.scrollLeft + el.clientWidth * 0.9, behavior: "smooth" });
    }, AUTOPLAY_MS);

    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, [events.length]);

  if (events.length === 0) return null;

  return (
    <section ref={revealRef} className="w-full">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-9">
        <div className="mb-4 flex items-end justify-between gap-3 sm:mb-6">
          <h2 className="truncate font-editorial text-headline-lg-mobile uppercase text-on-surface sm:text-headline-lg">
            {title}
          </h2>

          <div className="flex shrink-0 items-center gap-2">
            {viewAllHref && (
              <Link
                href={viewAllHref}
                className="flex items-center gap-1 font-ui text-label-md text-primary transition-opacity duration-quick hover:opacity-70"
              >
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <div className="hidden items-center gap-1.5 sm:flex">
              <RailArrow direction={-1} disabled={atStart} onClick={() => scrollByPage(-1)} />
              <RailArrow direction={1} disabled={atEnd} onClick={() => scrollByPage(1)} />
            </div>
          </div>
        </div>

        <div className="relative">
          <div
            ref={scrollerRef}
            onScroll={syncEdges}
            onPointerEnter={() => (pausedRef.current = true)}
            onPointerLeave={() => (pausedRef.current = false)}
            onPointerDown={() => (pausedRef.current = true)}
            onPointerUp={() => (pausedRef.current = false)}
            onPointerCancel={() => (pausedRef.current = false)}
            onFocusCapture={() => (pausedRef.current = true)}
            onBlurCapture={() => (pausedRef.current = false)}
            className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-2 sm:mx-0 sm:gap-5 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {events.map((event, i) => (
              <div
                key={event.id}
                className={cn(
                  "w-[46%] shrink-0 snap-start sm:w-[31%] lg:w-[23%]",
                  revealed ? "animate-reveal-up" : "opacity-0"
                )}
                // Staggered, but capped — past about the sixth card the delay
                // stops reading as choreography and starts reading as lag.
                style={{ animationDelay: revealed ? `${Math.min(i, 6) * 55}ms` : undefined }}
              >
                <EventCard event={event} variant={variant} />
              </div>
            ))}
          </div>

          {/* Edge fades, tablet and up only.
              They exist to pair with the arrow buttons — a hint that the row
              continues past the button you are about to press. Those buttons
              are themselves `hidden sm:flex`, and on a touch screen the
              affordance is the half-visible card at the edge, which needs no
              help. Left on at phone width they actively hurt: the gradient
              runs from the page colour, which is near-black on a phone, so
              it lays a dark veil over the first and last card and reads as a
              shadow sitting on top of the artwork.

              `from-background` rather than `from-surface`: the rail sits on
              the page background. The two tokens happen to hold the same
              value in both palettes today, so this changes nothing visually
              — it just stops the fade from developing a visible seam the
              first time someone gives `surface` its own shade. */}
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 hidden w-10 bg-gradient-to-r from-background to-transparent transition-opacity duration-quick sm:-left-1 sm:block",
              atStart ? "opacity-0" : "opacity-100"
            )}
          />
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 right-0 hidden w-10 bg-gradient-to-l from-background to-transparent transition-opacity duration-quick sm:-right-1 sm:block",
              atEnd ? "opacity-0" : "opacity-100"
            )}
          />
        </div>
      </div>
    </section>
  );
}

function RailArrow({
  direction,
  disabled,
  onClick,
}: {
  direction: -1 | 1;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = direction === -1 ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === -1 ? "Scroll left" : "Scroll right"}
      className="flex h-8 w-8 items-center justify-center rounded-full border border-glass-stroke text-on-surface-variant transition-all duration-quick ease-spring hover:scale-110 hover:text-on-surface disabled:pointer-events-none disabled:opacity-30"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
