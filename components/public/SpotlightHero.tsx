"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatEventDateIST } from "@/lib/ist-time";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";
import { readWishlist, toggleWishlist as toggleWishlistStorage } from "@/lib/wishlist";
import type { StorefrontEvent } from "./EventCard";

const AUTOPLAY_MS = 4500;
const MOBILE_AUTOPLAY_MS = 5000;

/** Top-of-homepage "spotlight" carousel — the asbl_go reference design's
 *  hero-card treatment (bold title over a full-bleed image) applied to real
 *  event data instead of hand-picked hero art. Shows the soonest handful of
 *  live/upcoming events; renders nothing if there's nothing to show.
 *
 *  Mobile/tablet (below `sm`) gets its own portrait 3D-coverflow treatment
 *  matching the asbl_go reference exactly (see the "How i want" recording):
 *  a single tall poster centered in view with the neighboring cards tilted
 *  and pushed back, sitting on a warm cream-to-orange gradient. Desktop
 *  (`sm` and up) keeps the existing flat landscape-card row untouched —
 *  this renders two separate subtrees gated by Tailwind breakpoints rather
 *  than branching on JS viewport detection, the same pattern used by
 *  StorefrontHeader/BrowseByVibe elsewhere on this page, so desktop never
 *  inherits mobile-only changes. */
export function SpotlightHero({ events }: { events: StorefrontEvent[] }) {
  const slides = events.slice(0, 6);
  if (slides.length === 0) return null;

  return (
    <section className="w-full">
      <MobileSpotlight slides={slides} />
      <DesktopSpotlight slides={slides} />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile / tablet — portrait 3D coverflow                             */
/* ------------------------------------------------------------------ */

function MobileSpotlight({ slides }: { slides: StorefrontEvent[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const activeIndexRef = useRef(0);
  const [active, setActive] = useState(0);

  // Manual scrollTo (computed from getBoundingClientRect), deliberately not
  // `scrollIntoView` — scrollIntoView also drags the whole page vertically
  // to reveal an off-screen target, which previously caused the autoplay
  // timer to yank a visitor's page back up to this section (fixed for the
  // desktop carousel below the same way).
  function goTo(i: number) {
    const track = trackRef.current;
    const card = cardRefs.current[i];
    if (!track || !card) return;
    const trackRect = track.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const offset = cardRect.left - trackRect.left + track.scrollLeft - (track.clientWidth - card.clientWidth) / 2;
    track.scrollTo({ left: offset, behavior: "smooth" });
  }

  // Coverflow math straight from the asbl_go reference: the centered card
  // sits flat and full-size, side cards tilt away in 3D (rotateY), shrink,
  // and recede (translateZ) the further they are from center, with their
  // image panning slightly for a subtle parallax read.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length === 0) return;

    function update() {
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
        const rel = Math.max(-1.4, Math.min(1.4, (cCenter - center) / track.clientWidth));
        const absRel = Math.abs(rel);
        card.style.transform = `translateX(${rel * 14}px) translateZ(${-absRel * 140}px) rotateY(${rel * -34}deg) scale(${1 - absRel * 0.14})`;
        card.style.zIndex = String(100 - Math.round(absRel * 100));
        card.style.opacity = String(1 - absRel * 0.35);
        const img = card.querySelector("img");
        if (img) img.style.transform = `translateX(${rel * -22}px) scale(1.08)`;
      });
      activeIndexRef.current = best;
      setActive(best);
    }

    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    update();

    let timer = setInterval(next, MOBILE_AUTOPLAY_MS);
    function resetTimer() {
      clearInterval(timer);
      timer = setInterval(next, MOBILE_AUTOPLAY_MS);
    }
    function next() {
      goTo((activeIndexRef.current + 1) % slides.length);
    }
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
    <div
      className="sm:hidden"
      style={{
        // Warm sunrise sweep matching the light/cream palette: starts from
        // the page background, through the surface-container tones, into
        // the same primary-container orange band the desktop cards use.
        background:
          "linear-gradient(to bottom, #fbf8f4 0%, #fbf8f4 18%, #f3e4e7 34%, #e6cbd0 50%, #d8c2c5 64%, #7a2e45 78%, #521b2d 92%, #521b2d 100%)",
      }}
    >
      <div
        ref={trackRef}
        className="flex gap-4 overflow-x-auto px-[10%] py-4 [-ms-overflow-style:none] [scroll-snap-type:x_mandatory] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ perspective: "1100px", perspectiveOrigin: "50% 45%" }}
      >
        {slides.map((event, i) => (
          <HeroCardCoverflow
            key={event.id}
            event={event}
            index={i}
            setRef={(el) => {
              cardRefs.current[i] = el;
            }}
          />
        ))}
      </div>

      {slides.length > 1 && (
        <div className="flex justify-center gap-2 pb-4">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={cn("h-2 w-2 rounded-full transition-all", i === active ? "bg-white" : "bg-white/40")}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function HeroCardCoverflow({
  event,
  index,
  setRef,
}: {
  event: StorefrontEvent;
  index: number;
  setRef: (el: HTMLAnchorElement | null) => void;
}) {
  const [wishlisted, setWishlisted] = useState(false);

  useEffect(() => {
    setWishlisted(readWishlist().has(event.id));
  }, [event.id]);

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setWishlisted(toggleWishlistStorage(event.id));
  }

  const dateLine = event.startDate ? formatEventDateIST(event.startDate, "d MMM") : null;
  const timeLine = event.startDate ? formatEventDateIST(event.startDate, "h:mm a") : null;
  const subtitle = dateLine && timeLine ? `${dateLine} · ${timeLine} onwards` : event.venue || null;
  const heroImageUrl = event.spotlightImageUrl || event.imageUrl;

  return (
    <Link
      ref={setRef}
      href={`/campaign/${event.code}/event`}
      data-idx={index}
      className="relative w-[78%] shrink-0 overflow-hidden rounded-[34px] bg-ink-950 shadow-[0_26px_50px_-18px_rgba(150,55,10,0.38),0_10px_20px_-12px_rgba(150,55,10,0.28)] [backface-visibility:hidden] [scroll-snap-align:center]"
      style={{ aspectRatio: "3 / 4" }}
    >
      {heroImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={heroImageUrl} alt={event.name} className="absolute inset-0 h-[112%] w-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary-container to-[#2a0c16] px-6 text-center text-sm font-medium text-white/80">
          {event.name}
        </div>
      )}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to top, rgba(10,4,0,.82) 0%, rgba(12,5,0,.58) 24%, rgba(20,7,0,.24) 44%, rgba(255,84,0,.06) 62%, rgba(255,84,0,0) 82%)",
        }}
      />

      <button
        onClick={toggle}
        aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
        className="absolute right-[18px] top-[18px] z-10 flex h-[42px] w-[42px] items-center justify-center rounded-full bg-black/35 text-white backdrop-blur"
      >
        <Heart className={cn("h-4 w-4", wishlisted ? "fill-[#b79663] text-[#b79663]" : "text-white")} />
      </button>

      <div className="absolute inset-x-[22px] bottom-[26px] z-10">
        <p className="line-clamp-2 break-words font-editorial text-xs font-extrabold uppercase leading-[1.15] tracking-wide text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.7)]">
          {event.name}
        </p>
        {subtitle && (
          <p className="mt-1.5 text-xs font-medium text-white/95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
            {subtitle}
          </p>
        )}
      </div>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Desktop / tablet-landscape — unchanged from before                  */
/* ------------------------------------------------------------------ */

function DesktopSpotlight({ slides }: { slides: StorefrontEvent[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.idx);
            if (!Number.isNaN(idx)) setActive(idx);
          }
        }
      },
      { root: track, threshold: 0.6 }
    );
    cardRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides.length]);

  // Scrolls just the horizontal card track — deliberately NOT
  // `element.scrollIntoView()`. scrollIntoView also scrolls the page
  // vertically to bring its target on-screen when the target isn't
  // currently visible, which meant the autoplay timer below was yanking a
  // visitor's whole page back up to this section every few seconds if
  // they'd scrolled down past it. Computing the track's own scrollLeft
  // keeps the effect entirely inside this horizontal-scroll container.
  function goTo(i: number) {
    const track = trackRef.current;
    const card = cardRefs.current[i];
    if (!track || !card) return;
    const trackRect = track.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const offset = cardRect.left - trackRect.left + track.scrollLeft - (track.clientWidth - card.clientWidth) / 2;
    track.scrollTo({ left: offset, behavior: "smooth" });
  }

  // Auto-advances through the cards like the AdCarousel banners do — pauses
  // while the pointer is over the row so it doesn't yank a card away from
  // under someone mid-read, and stops entirely once there's only one slide.
  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = setInterval(() => {
      setActive((current) => {
        const next = (current + 1) % slides.length;
        goTo(next);
        return next;
      });
    }, AUTOPLAY_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides.length, paused]);

  return (
    <div className="hidden sm:block">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <p className="mb-4 text-xs font-extrabold uppercase tracking-[0.14em] text-primary sm:mb-5 sm:text-sm">
          Spotlight
        </p>

        <div
          ref={trackRef}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 [-ms-overflow-style:none] [scroll-snap-type:x_mandatory] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:gap-6 sm:px-0"
        >
          {slides.map((event, i) => (
            <HeroCard
              key={event.id}
              event={event}
              index={i}
              setRef={(el) => {
                cardRefs.current[i] = el;
              }}
            />
          ))}
        </div>

        {slides.length > 1 && (
          <div className="mt-4 flex justify-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                onClick={() => {
                  setActive(i);
                  goTo(i);
                }}
                aria-label={`Go to slide ${i + 1}`}
                className={cn("h-1.5 rounded-full transition-all", i === active ? "w-6 bg-primary" : "w-1.5 bg-outline-variant")}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HeroCard({
  event,
  index,
  setRef,
}: {
  event: StorefrontEvent;
  index: number;
  setRef: (el: HTMLAnchorElement | null) => void;
}) {
  const [wishlisted, setWishlisted] = useState(false);

  useEffect(() => {
    setWishlisted(readWishlist().has(event.id));
  }, [event.id]);

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setWishlisted(toggleWishlistStorage(event.id));
  }

  // Date + time replaces the old "By {organizer} | {time} onwards" copy —
  // the poster image itself already carries the event's own branding/title.
  const dateLine = event.startDate ? formatEventDateIST(event.startDate, "d MMM") : null;
  const timeLine = event.startDate ? formatEventDateIST(event.startDate, "h:mm a") : null;
  const subtitle = dateLine && timeLine ? `${dateLine} · ${timeLine} onwards` : event.venue || null;
  const heroImageUrl = event.spotlightImageUrl || event.imageUrl;

  return (
    <Link
      ref={setRef}
      href={`/campaign/${event.code}/event`}
      data-idx={index}
      className="group relative aspect-[16/10] w-[85%] shrink-0 overflow-hidden rounded-[28px] bg-ink-950 shadow-[0_26px_50px_-18px_rgba(150,55,10,0.45),0_10px_20px_-12px_rgba(150,55,10,0.3)] transition-transform duration-300 [scroll-snap-align:center] hover:-translate-y-1 sm:w-[31%]"
    >
      {heroImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={heroImageUrl}
          alt={event.name}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary-container to-[#2a0c16] px-6 text-center text-sm font-medium text-white/80">
          {event.name}
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

      <button
        onClick={toggle}
        aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-transform active:scale-90"
      >
        <Heart className={cn("h-4 w-4", wishlisted ? "fill-[#b79663] text-[#b79663]" : "text-white")} />
      </button>

      <div className="absolute inset-x-5 bottom-5">
        <p className="line-clamp-2 break-words font-editorial text-base font-extrabold uppercase leading-[1.1] tracking-wide text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.7)] sm:text-lg">
          {event.name}
        </p>
        {subtitle && (
          <p className="mt-2 text-sm font-medium text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">{subtitle}</p>
        )}
      </div>
    </Link>
  );
}
