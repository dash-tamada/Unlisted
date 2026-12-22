"use client";

import Image from "next/image";
import Link from "next/link";
import { VIBE_ACCENTS, VIBE_IMAGES, VIBE_LABELS, type VibeLabel } from "@/lib/vibes";
import { useScene } from "@/components/motion/scene";
import { StorefrontHeader } from "./StorefrontHeader";
import { MobileTabBar } from "./MobileTabBar";
import { EventRow } from "./EventRow";
import { Footer } from "./Footer";
import type { StorefrontEvent } from "./EventCard";

/** What is behind one of the homepage's vibe doors: a cover that holds still
 *  while that vibe's events slide up over it. */
export function VibeCoverPage({ label, events }: { label: VibeLabel; events: StorefrontEvent[] }) {
  const ref = useScene<HTMLDivElement>(
    "page",
    (el) => {
      const img = el.querySelector<HTMLElement>(".cover__img");
      return (p) => {
        if (img) img.style.transform = `scale(${(1.02 + p * 0.14).toFixed(4)})`;
      };
    },
    0
  );
  // Null for a category nobody has chosen artwork for yet, which gets its
  // accent colour instead so the cover still reads as designed.
  const image = VIBE_IMAGES[label];

  return (
    <div className="relative min-h-dvh bg-background font-sans text-on-background antialiased">
      <StorefrontHeader />

      <div ref={ref} className="cover">
        {image ? (
          <Image src={image} alt="" fill priority sizes="100vw" className="cover__img object-cover" />
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(160deg, rgb(${VIBE_ACCENTS[label]} / .4), #2a0c16)` }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#1a060e] via-[#1a060e]/35 to-[#1a060e]/50" />
        <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 sm:pb-12">
          <h1 className="page-title font-display text-[clamp(5rem,19vw,17rem)] font-bold uppercase leading-[0.86] text-[#F6F0E9]">
            <span>{label}</span>
          </h1>
        </div>
      </div>

      <div className="cover-over">
        <nav
          aria-label="Other vibes"
          className="mx-auto flex w-full max-w-7xl gap-2 overflow-x-auto px-4 pt-6 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {VIBE_LABELS.filter((l) => l !== label).map((l) => (
            <Link
              key={l}
              href={`/vibe/${encodeURIComponent(l)}`}
              className="flex h-11 shrink-0 items-center rounded-sm border border-glass-stroke px-5 font-ui text-label-md text-on-surface-variant transition-colors duration-quick hover:border-primary hover:text-primary"
            >
              {l}
            </Link>
          ))}
        </nav>

        <EventRow
          title={`${events.length} ${events.length === 1 ? "event" : "events"}`}
          events={events}
          variant="upcoming"
          forceGrid
        />
        {events.length === 0 && (
          <p className="mx-auto max-w-7xl px-4 py-20 font-ui text-body-md text-on-surface-variant sm:px-6">
            Nothing in {label} yet.{" "}
            <Link href="/events" className="text-primary underline underline-offset-4">
              See all events
            </Link>
          </p>
        )}
        <Footer />
        <div className="h-24 md:hidden" aria-hidden />
      </div>
      <MobileTabBar />
    </div>
  );
}