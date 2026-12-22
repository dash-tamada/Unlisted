"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { addScene, prefersStill } from "@/components/motion/scene";
import { formatEventDateIST } from "@/lib/ist-time";
import type { StorefrontEvent } from "./EventCard";
import { SectionHeading } from "./SectionHeading";

/** Events as a deck of full-width rooms. Each one sticks under the header and
 *  the next slides over it, while the covered one settles back into the dark. */
export function SpotlightStack({
  events,
  eyebrow,
  title,
  live = false,
}: {
  events: StorefrontEvent[];
  eyebrow: string;
  title: string;
  live?: boolean;
}) {
  const listRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list || prefersStill()) return;
    const items = [...list.children] as HTMLElement[];
    // A card's progress is how much of it the following card has covered.
    const covered = items.slice(0, -1).map((item, i) => {
      const card = item.querySelector<HTMLElement>(".stack__card")!;
      const shade = item.querySelector<HTMLElement>(".stack__shade")!;
      return addScene(
        () => {
          const r = item.getBoundingClientRect();
          return 1 - (items[i + 1].getBoundingClientRect().top - r.top) / r.height;
        },
        (p) => {
          card.style.transform = `scale(${(1 - p * 0.07).toFixed(4)})`;
          shade.style.opacity = (p * 0.72).toFixed(3);
        }
      );
    });
    return () => covered.forEach((scene) => scene.stop());
  }, [events.length]);

  if (events.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-28">
      <SectionHeading eyebrow={eyebrow} title={title} href="/events" />
      <ol ref={listRef} className="stack">
        {events.map((event, i) => {
          const image = event.spotlightImageUrl || event.imageUrl;
          return (
            <li key={event.id} className="stack__item" style={{ "--n": i } as CSSProperties}>
              <Link href={`/campaign/${event.code}/event`} className="stack__card group">
                {image && (
                  <Image
                    src={image}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 1232px, 100vw"
                    className="object-cover transition-transform duration-[1200ms] ease-expo group-hover:scale-[1.04]"
                  />
                )}
                <span className="stack__scrim" />
                <span className="eyebrow absolute left-5 top-5 flex items-center gap-3 text-[#F6F0E9] sm:left-10 sm:top-9">
                  {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />}
                  {live ? "Live now" : event.category}
                </span>
                <span className="absolute inset-x-5 bottom-6 block sm:inset-x-10 sm:bottom-10">
                  <span className="block max-w-3xl font-display text-[2.75rem] font-bold uppercase leading-[0.92] text-[#F6F0E9] sm:text-[clamp(3.5rem,6.5vw,6rem)]">
                    {event.name}
                  </span>
                  <span className="mt-5 flex flex-wrap items-center gap-x-7 gap-y-2 font-ui text-body-sm text-[#F6F0E9]/85">
                    {event.startDate && (
                      <span className="text-primary">{formatEventDateIST(event.startDate, "EEE d MMM · h:mm a")}</span>
                    )}
                    {event.venue && (
                      <span className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0" /> {event.venue}
                      </span>
                    )}
                    <span>
                      {event.isPaid
                        ? event.priceAmount != null && `From ₹${event.priceAmount.toLocaleString("en-IN")}`
                        : "Free entry"}
                    </span>
                  </span>
                </span>
                <span className="stack__shade" />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}