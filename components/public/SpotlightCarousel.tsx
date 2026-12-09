"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatEventDateIST } from "@/lib/ist-time";
import { EventWishlistButton } from "@/components/public/EventWishlistButton";
import type { StorefrontEvent } from "@/components/public/EventCard";
import { cn } from "@/lib/cn";

/** Phone spotlight carousel: one portrait poster centred, its neighbours
 *  peeking in from both edges, caption underneath, dots below that.
 *
 *  A separate component from HeroCarousel rather than a set of responsive
 *  classes on it. The two are different objects: the desktop hero is a
 *  full-bleed slide with an ambient warped backdrop behind it, this is a
 *  card you can see the edges of. Sharing one component would mean every
 *  future change to either having to be reasoned about in both, and the
 *  desktop hero's liquid filter layers are expensive to keep mounted on a
 *  phone just to hide them.
 *
 *  Geometry is expressed in vw so it needs no measurement pass and no
 *  resize listener: the card is CARD_VW wide, the gutter either side is
 *  half of what's left, and moving to slide n is a translate of
 *  n * (CARD_VW + GAP_VW). Measuring in pixels would mean a layout read on
 *  every resize and a first paint at the wrong offset. */
const CARD_VW = 66;
const GAP_VW = 3;
const SIDE_VW = (100 - CARD_VW) / 2;

/** Still time on a slide, and the travel time between them. Matches the
 *  timing already tuned for the desktop hero so the two don't feel like
 *  different products at different widths. */
const DWELL_MS = 3000;
const SLIDE_MS = 700;
const SWIPE_THRESHOLD_PX = 50;

export function SpotlightCarousel({ events }: { events: StorefrontEvent[] }) {
  const slides = events.slice(0, 8);
  const [index, setIndex] = useState(0);
  const [dragPx, setDragPx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  // Set while a finger is down or the tab is hidden. Autoplay checks this
  // rather than being cleared and rebuilt, so a swipe can't leave the page
  // with two timers running.
  const pausedRef = useRef(false);

  const go = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      setIndex(((next % slides.length) + slides.length) % slides.length);
    },
    [slides.length]
  );

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      if (pausedRef.current) return;
      setIndex((i) => (i + 1) % slides.length);
    }, DWELL_MS + SLIDE_MS);
    return () => clearInterval(timer);
  }, [slides.length]);

  // A carousel advancing in a background tab is animation nobody sees, and
  // on a phone it is animation nobody sees costing battery.
  useEffect(() => {
    function onVisibility() {
      pausedRef.current = document.hidden;
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (slides.length === 0) return null;

  const active = slides[index];
  const dateLabel = active.startDate ? formatEventDateIST(active.startDate, "EEE, dd MMM, h:mm a") : null;
  const place = [active.venue, active.propertyLocationName].filter(Boolean).join(" | ");

  function onPointerDown(e: React.PointerEvent) {
    startXRef.current = e.clientX;
    pausedRef.current = true;
    setDragging(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (startXRef.current === null) return;
    setDragPx(e.clientX - startXRef.current);
  }

  function onPointerUp() {
    if (startXRef.current === null) return;
    const moved = dragPx;
    startXRef.current = null;
    setDragging(false);
    setDragPx(0);
    pausedRef.current = false;
    if (moved <= -SWIPE_THRESHOLD_PX) go(index + 1);
    else if (moved >= SWIPE_THRESHOLD_PX) go(index - 1);
  }

  return (
    <section className="w-full overflow-hidden pb-2 md:hidden">
      <div
        className="touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className={cn("flex items-stretch", !dragging && "transition-transform ease-slide")}
          style={{
            gap: `${GAP_VW}vw`,
            paddingInline: `${SIDE_VW}vw`,
            transform: `translate3d(calc(${-index * (CARD_VW + GAP_VW)}vw + ${dragPx}px), 0, 0)`,
            transitionDuration: dragging ? undefined : `${SLIDE_MS}ms`,
          }}
        >
          {slides.map((event, i) => {
            const isActive = i === index;
            return (
              <Link
                key={event.id}
                href={`/campaign/${event.code}/event`}
                // Only the centred card is reachable. A peeking neighbour is
                // 17vw of tappable target sitting under the edge of the
                // screen — easy to hit while swiping, and landing on an
                // event page you never chose is the worst outcome here.
                tabIndex={isActive ? undefined : -1}
                aria-hidden={!isActive}
                onClick={(e) => {
                  if (!isActive || Math.abs(dragPx) > 4) e.preventDefault();
                }}
                className={cn(
                  "relative block shrink-0 overflow-hidden rounded-hero bg-surface-container ring-1 ring-primary/25 transition-[transform,opacity] ease-slide",
                  isActive ? "scale-100 opacity-100" : "scale-[0.93] opacity-50"
                )}
                style={{ width: `${CARD_VW}vw`, transitionDuration: `${SLIDE_MS}ms` }}
              >
                <div className="relative aspect-[3/4] w-full">
                  {event.spotlightImageUrl || event.imageUrl ? (
                    // Only the first three posters load up front. All eight
                    // were fetching at full size on first paint — about a
                    // megabyte and a half of artwork for one visible card,
                    // on the connection least able to afford it. Three
                    // covers the visible card plus both peeking neighbours,
                    // so the first swipe in either direction is still
                    // instant; the rest arrive as they are approached.
                    <Image
                      src={event.spotlightImageUrl || event.imageUrl || ""}
                      alt={event.name}
                      fill
                      sizes="66vw"
                      priority={i === 0}
                      // `loading` is left off the priority image on purpose:
                      // Next warns when both are set, since priority already
                      // implies eager.
                      loading={i === 0 ? undefined : i <= 2 ? "eager" : "lazy"}
                      className="object-cover"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-surface-container-high px-4 text-center">
                      <span className="font-editorial text-sm font-bold uppercase text-on-surface-variant">
                        {event.name}
                      </span>
                    </div>
                  )}

                  {event.category && (
                    <span className="eyebrow absolute left-3 top-3 rounded-sm bg-[#1a060e]/70 px-2.5 py-1 !text-[9px] !tracking-[0.25em] text-primary backdrop-blur-sm">
                      {event.category}
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Caption lives outside the track. Inside it, every slide would need
          its own copy sliding along with the posters, which makes six
          titles animate for one that is ever read — and the text would
          shrink and fade with its card. */}
      <div className="mx-auto mt-4 max-w-[86vw] px-1 text-center">
        <div className="flex items-start justify-center gap-2">
          <h3 className="min-w-0 flex-1 truncate font-display text-[1.75rem] font-semibold uppercase leading-tight tracking-[0.01em] text-on-surface">
            {active.name}
          </h3>
          <span className="shrink-0">
            <EventWishlistButton id={active.id} />
          </span>
        </div>
        {(dateLabel || place) && (
          <p className="mt-1 font-ui text-body-sm leading-snug text-on-surface-variant">
            {dateLabel}
            {dateLabel && place ? " • " : ""}
            {place}
          </p>
        )}
      </div>

      {slides.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-1.5">
          {slides.map((s, i) => (
            <button
              key={s.id}
              onClick={() => go(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={cn(
                "h-px transition-all duration-quick",
                i === index ? "w-8 bg-primary" : "w-4 bg-on-surface-variant/40"
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}
