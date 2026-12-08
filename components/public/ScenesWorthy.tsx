"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { formatEventDateIST } from "@/lib/ist-time";
import { AdCarousel } from "./AdCarousel";
import type { StorefrontEvent } from "./EventCard";

const AUTOPLAY_MS = 2600;

/** The reference design's "Scenes Worthy" promo block — a bold headline
 *  paired with an admin-uploaded square illustration (Advertisements page,
 *  placement AFTER_BROWSE_VIBE), followed by a horizontal row of upcoming
 *  events styled as posters on a solid orange band. Purely decorative if
 *  there's no illustration uploaded yet or nothing upcoming to show — each
 *  half renders independently and simply omits itself.
 *
 *  The poster row auto-advances on its own (matches the reference
 *  recording) — same manual-scrollTo technique as SpotlightHero's mobile
 *  carousel, not `scrollIntoView`, for the same reason: scrollIntoView
 *  would drag the whole page vertically to reveal an off-screen card. This
 *  whole component only renders on mobile/tablet (see StorefrontHome.tsx's
 *  `sm:hidden` wrapper), so the animation is automatically desktop-free. */
export function ScenesWorthy({ events }: { events: StorefrontEvent[] }) {
  // Shows every live/upcoming event, not just a curated handful — on
  // mobile/tablet this poster row is the only place events show above the
  // fold (the separate "Upcoming Events" row is hidden there), so nothing
  // should be left out of it.
  const slides = events;
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const activeIndexRef = useRef(0);

  function goTo(i: number) {
    const track = trackRef.current;
    const card = cardRefs.current[i];
    if (!track || !card) return;
    const trackRect = track.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const offset = cardRect.left - trackRect.left + track.scrollLeft - (track.clientWidth - card.clientWidth) / 2;
    track.scrollTo({ left: offset, behavior: "smooth" });
  }

  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length <= 1) return;

    function updateActiveIndex() {
      if (!track) return;
      const cards = cardRefs.current.filter((c): c is HTMLAnchorElement => !!c);
      const center = track.scrollLeft + track.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      cards.forEach((card, i) => {
        const cCenter = card.offsetLeft + card.offsetWidth / 2 - track.offsetLeft;
        const dist = Math.abs(cCenter - center);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      activeIndexRef.current = best;
    }

    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(updateActiveIndex);
    };
    track.addEventListener("scroll", onScroll, { passive: true });

    let timer = setInterval(next, AUTOPLAY_MS);
    function resetTimer() {
      clearInterval(timer);
      timer = setInterval(next, AUTOPLAY_MS);
    }
    function next() {
      goTo((activeIndexRef.current + 1) % slides.length);
    }
    // Resets (not permanently pauses) the timer on touch — there's no
    // hover on mobile, so a fresh interval after each manual swipe reads
    // better than either ignoring interaction or stopping autoplay for
    // good.
    track.addEventListener("pointerdown", resetTimer, { passive: true });

    return () => {
      track.removeEventListener("scroll", onScroll);
      track.removeEventListener("pointerdown", resetTimer);
      clearInterval(timer);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides.length]);

  return (
    <section className="w-full">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <div className="flex items-center gap-4 sm:gap-8">
          <h2 className="flex-1 font-editorial text-[2.6rem] font-extrabold uppercase leading-[0.92] tracking-wide text-primary sm:text-6xl">
            Scenes
            <br />
            Worthy
          </h2>
          <div className="aspect-square w-[38%] max-w-[220px] shrink-0 overflow-hidden rounded-[24px] bg-mist-100 shadow-[0_14px_30px_-14px_rgba(150,55,10,0.35)] sm:rounded-[28px]">
            <AdCarousel placement="SCENES_WORTHY_ART" fill />
          </div>
        </div>
      </div>

      {slides.length > 0 && (
        <div className="mt-6 bg-gradient-to-b from-[#7A2E45] to-[#622237] py-6 sm:mt-8 sm:py-8">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
            {/* overflow-y-visible is deliberate: setting only overflow-x
                otherwise makes the browser compute overflow-y as "auto" too
                (a CSS quirk), which was clipping the poster cards' date
                badge where it's meant to overlap up over the image. */}
            <div
              ref={trackRef}
              className="-mx-4 flex gap-4 overflow-x-auto overflow-y-visible px-4 pb-2 [-ms-overflow-style:none] [scroll-snap-type:x_mandatory] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:gap-5 sm:px-0"
            >
              {slides.map((event, i) => (
                <PosterCard
                  key={event.id}
                  event={event}
                  setRef={(el) => {
                    cardRefs.current[i] = el;
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** The Scenes Worthy poster card — deliberately its own thing rather than
 *  the shared EventCard: a round date badge sits over the bottom-left
 *  corner of the poster image itself, title + venue underneath in their
 *  own two lines. EventCard's own badge-beside-caption-below-the-image
 *  layout is unrelated and stays as-is everywhere else on the site. */
function PosterCard({
  event,
  setRef,
}: {
  event: StorefrontEvent;
  setRef: (el: HTMLAnchorElement | null) => void;
}) {
  const day = event.startDate ? formatEventDateIST(event.startDate, "d") : null;
  const month = event.startDate ? formatEventDateIST(event.startDate, "MMM") : null;

  return (
    <Link
      ref={setRef}
      href={`/campaign/${event.code}/event`}
      className="group block w-[150px] shrink-0 [scroll-snap-align:center] sm:w-[190px]"
    >
      <div className="relative">
        <div className="aspect-[4/5] w-full overflow-hidden rounded-[18px] bg-ink-950 shadow-[0_14px_30px_-14px_rgba(60,20,0,0.45)]">
          {event.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={event.imageUrl}
              alt={event.name}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#7A2E45] to-[#3D1321] px-4 text-center text-sm font-medium text-white/80">
              {event.name}
            </div>
          )}
        </div>

        {day && (
          // Sits fully inside the image's own box (bottom: 0, not a
          // negative offset that pokes outside it) rather than straddling
          // the image/caption seam — a badge hanging past its container's
          // bounds depends on every ancestor between here and the
          // scrollable row correctly staying overflow-visible, which kept
          // getting clipped one way or another. Fully inside is guaranteed
          // to render regardless of any ancestor's overflow setting.
          <span className="absolute bottom-2 left-2 flex h-12 w-12 flex-col items-center justify-center rounded-full bg-white text-center leading-none shadow-[0_6px_14px_rgba(40,15,0,0.35)] ring-2 ring-white/60">
            <span className="text-sm font-extrabold text-primary">{day}</span>
            <span className="text-[8px] font-bold uppercase tracking-wide text-ink-500">{month}</span>
          </span>
        )}
      </div>

      <div className="mt-2.5 pr-1">
        <p className="line-clamp-1 font-editorial text-sm font-extrabold uppercase leading-tight text-ink-900">
          {event.name}
        </p>
        {event.venue && <p className="mt-0.5 truncate text-xs text-ink-500">{event.venue}</p>}
      </div>
    </Link>
  );
}
