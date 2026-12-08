"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatEventDateIST } from "@/lib/ist-time";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { cn } from "@/lib/cn";
import type { StorefrontEvent } from "./EventCard";

// How long a slide sits STILL before the next one starts moving. The timer
// below adds the travel time on top, because it restarts the moment the
// position changes — i.e. when the transition begins, not when it ends.
// Setting this to 3000 on its own would have given roughly 1.9s of rest.
const DWELL_MS = 3000;
const SWIPE_THRESHOLD_PX = 60;
// Travel time. Trimmed from 1070ms now that the dwell is 3s: with a short
// rest between slides, a full second of movement makes the carousel feel
// like it is almost always in motion.
const SLIDE_MS = 900;

/**
 * Swipeable poster carousel for the top of the storefront.
 *
 * Slides sit on one horizontal track that translates by whole viewport
 * widths, so the outgoing slide exits left as the incoming one arrives from
 * the right — everything, artwork included, travelling together.
 *
 * The loop is seamless because the first slide is rendered a second time at
 * the end of the track. Advancing off the last real slide animates onto that
 * copy, and once the transition finishes the index snaps back to 0 with the
 * transition suppressed. Since the copy is pixel-identical to slide 0, the
 * snap is invisible — the alternative, rewinding the track through every
 * slide, is the lurch you see on carousels that don't bother.
 */
export function HeroCarousel({ events }: { events: StorefrontEvent[] }) {
  const slides = events.slice(0, 6);
  const count = slides.length;

  // Position runs 0..count inclusive: `count` is the cloned first slide.
  const [position, setPosition] = useState(0);
  const [instant, setInstant] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dragPx, setDragPx] = useState(0);
  const dragStartX = useRef<number | null>(null);
  const dragging = dragStartX.current !== null;

  const activeIndex = position % Math.max(count, 1);

  const next = useCallback(() => setPosition((p) => p + 1), []);

  const prev = useCallback(() => {
    setPosition((p) => {
      if (p > 0) return p - 1;
      // At the very start there is nothing to the left, so jump to the clone
      // at the far end with no transition; the animation to the real last
      // slide then runs from there on the following frame.
      setInstant(true);
      return count;
    });
  }, [count]);

  // Re-enable transitions one frame after an instant jump. Two nested rAFs
  // rather than one: a single frame can be coalesced with the state update
  // that set the position, which would animate the jump we just hid.
  useEffect(() => {
    if (!instant) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)));
    return () => cancelAnimationFrame(id);
  }, [instant, position]);

  // Autoplay pauses on hover, on focus within, and while the tab is hidden —
  // without the last one you return to a tab that has silently advanced
  // through every slide while you were gone.
  useEffect(() => {
    if (paused || dragging || count <= 1) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const timer = setTimeout(next, DWELL_MS + SLIDE_MS);
    return () => clearTimeout(timer);
  }, [position, paused, dragging, count, next]);

  useEffect(() => {
    function onVisibility() {
      setPaused(document.hidden);
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  function handleTransitionEnd() {
    if (position === count) {
      setInstant(true);
      setPosition(0);
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    if (count <= 1) return;
    dragStartX.current = e.clientX;
  }

  function onPointerMove(e: React.PointerEvent) {
    if (dragStartX.current === null) return;
    setDragPx(e.clientX - dragStartX.current);
  }

  function onPointerUp() {
    if (dragStartX.current === null) return;
    const delta = dragPx;
    dragStartX.current = null;
    setDragPx(0);
    if (Math.abs(delta) < SWIPE_THRESHOLD_PX) return;
    if (delta < 0) next();
    else prev();
  }

  if (count === 0) return null;

  // The cloned first slide only earns its place when there is a loop to make
  // seamless; a single-slide hero would just render the same poster twice.
  const track = count > 1 ? [...slides, slides[0]] : slides;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured events"
      className="relative w-full overflow-hidden bg-surface"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {/* Declared once and referenced by every layer. fractalNoise plus a
          displacement map is what bends the artwork; a blur alone only
          softens edges, which is the difference between "blurry" and
          "liquid". Zero-sized so it never affects layout. */}
      <svg aria-hidden className="absolute h-0 w-0" focusable="false">
        <defs>
          <filter id="hero-liquid" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="4" seed="7" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="90" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      <div
        className={cn("flex w-full", !instant && !dragging && "transition-transform ease-slide")}
        style={{
          transform: `translate3d(calc(${-position * 100}% + ${dragPx}px), 0, 0)`,
          transitionDuration: instant || dragging ? "0ms" : `${SLIDE_MS}ms`,
        }}
        onTransitionEnd={handleTransitionEnd}
      >
        {track.map((event, i) => (
          <HeroSlide
            key={`${event.id}-${i}`}
            event={event}
            hidden={i !== position}
            dragging={dragging}
            // Only the slide in view and its immediate neighbours paint the
            // liquid backdrop. Every slide rendering two displacement-
            // filtered full-bleed images means the compositor drags all of
            // them through every transition, which is the single biggest
            // source of stutter here. Neighbours are included so the layer
            // is already painted before it scrolls into view.
            ambient={Math.abs(i - position) <= 1}
          />
        ))}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Previous event"
            className="absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface shadow-sm transition-transform duration-quick ease-spring hover:scale-110 md:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next event"
            className="absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface shadow-sm transition-transform duration-quick ease-spring hover:scale-110 md:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Widening pill rather than dots: position is readable at a glance
              instead of asking people to count. */}
          <div className="absolute inset-x-0 bottom-5 z-20 flex justify-center gap-1.5">
            {slides.map((event, i) => (
              <button
                key={event.id}
                type="button"
                onClick={() => setPosition(i)}
                aria-label={`Go to ${event.name}`}
                aria-current={i === activeIndex}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-smooth ease-expo",
                  i === activeIndex ? "w-7 bg-on-surface" : "w-1.5 bg-on-surface/30 hover:bg-on-surface/60"
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function HeroSlide({
  event,
  hidden,
  dragging,
  ambient,
}: {
  event: StorefrontEvent;
  hidden: boolean;
  dragging: boolean;
  /** Paint the filtered backdrop layers. False for far-off slides. */
  ambient: boolean;
}) {
  return (
    <div
      aria-hidden={hidden}
      // shrink-0 is what keeps each slide a full viewport wide inside the
      // flex track; without it they would compress to share the row.
      className="relative w-full shrink-0"
    >
      <div className="absolute inset-0 overflow-hidden">
        {ambient && event.spotlightImageUrl && (
          <>
            {/* Blur stays modest: the displacement runs FIRST, so heavy blur
                past roughly 20px smears the warp away and leaves a plain
                soft photo. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.spotlightImageUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-[0.45] motion-safe:animate-liquid-a"
              style={{ filter: "url(#hero-liquid) blur(16px) saturate(0.85)" }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.spotlightImageUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-[0.28] motion-safe:animate-liquid-b"
              style={{ filter: "url(#hero-liquid) blur(38px) saturate(0.6)" }}
            />
          </>
        )}

        {/* Weighted hard to the left, where the copy lives, and released to
            nothing by halfway — a scrim spread evenly across the full width
            protects text that isn't there and erases artwork that is. */}
        <div className="absolute inset-0 bg-gradient-to-r from-surface from-5% via-surface/65 via-45% to-transparent" />
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-surface to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-surface to-transparent" />
      </div>

      <div className="relative mx-auto grid w-full max-w-5xl items-center gap-7 px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-14 md:grid-cols-[minmax(0,1fr)_minmax(0,340px)] md:gap-12">
        <div className="order-2 text-left md:order-1">
          {(event.startDate || event.category) && (
            <p className="font-ui text-label-lg uppercase tracking-[0.08em] text-on-surface/70">
              {event.startDate ? formatEventDateIST(event.startDate, "EEE, d MMM") : event.category}
              {event.startDate && event.category ? ` · ${event.category}` : ""}
            </p>
          )}

          {/* clamp() rather than breakpoint jumps, so a long event name
              shrinks smoothly instead of reflowing to four lines at one
              specific width. */}
          <h1
            className="mt-2.5 font-editorial font-extrabold uppercase leading-[1.03] tracking-[-0.02em] text-on-surface"
            style={{ fontSize: "clamp(2rem, 5.2vw, 3.75rem)" }}
          >
            {event.name}
          </h1>

          {event.venue && (
            <p className="mt-3 flex items-start gap-2 font-ui text-body-lg text-on-surface">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-primary" />
              <span>{event.venue}</span>
            </p>
          )}

          {event.isPaid && event.priceAmount != null && (
            <p className="mt-4 font-editorial text-headline-sm text-on-surface">
              ₹{event.priceAmount.toLocaleString("en-IN")}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={`/campaign/${event.code}/event`}
              // draggable=false and the drag guard below stop a swipe from
              // being treated as a click on release — the single most common
              // way a swipeable carousel navigates away by accident.
              draggable={false}
              onClick={(e) => dragging && e.preventDefault()}
              tabIndex={hidden ? -1 : undefined}
              className="rounded-full bg-on-surface px-8 py-4 font-ui text-label-lg text-surface transition-transform duration-quick ease-spring hover:scale-[1.03] active:scale-95"
            >
              {event.isPaid ? "Book tickets" : "View event"}
            </Link>
          </div>
        </div>

        <Link
          href={`/campaign/${event.code}/event`}
          draggable={false}
          onClick={(e) => dragging && e.preventDefault()}
          tabIndex={hidden ? -1 : undefined}
          className="group relative order-1 mx-auto block w-[64%] max-w-[300px] shrink-0 overflow-hidden rounded-card shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)] md:order-2 md:mx-0 md:w-full md:max-w-none"
        >
          <div className="aspect-[3/4] w-full bg-surface-container">
            {event.spotlightImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={event.spotlightImageUrl}
                alt={event.name}
                draggable={false}
                className="h-full w-full object-cover transition-transform duration-smooth ease-expo group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary-container to-surface-container-high p-4 text-center font-editorial text-lg font-bold uppercase text-on-primary-container">
                {event.name}
              </div>
            )}
          </div>
        </Link>
      </div>
    </div>
  );
}
