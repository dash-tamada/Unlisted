"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { useScene, type Draw } from "@/components/motion/scene";
import { formatEventDateIST } from "@/lib/ist-time";
import type { StorefrontEvent } from "./EventCard";

/** Gap between the opening and its gold frame. Matches .door-hero__frame. */
const FRAME_GAP = 12;

/** Measures the door as the stylesheet laid it out, ajar, and returns the
 *  drawing of it at any point between there and wide open. */
function openDoor(el: HTMLElement, grow: number): Draw {
  const q = (name: string) => el.querySelector<HTMLElement>(`.door-hero__${name}`);
  const [door, frame, img, scrim, left, right, when, name] = [
    "door", "frame", "img", "scrim", "word--l", "word--r", "when", "name",
  ].map(q);
  const stage = q("stage")!;
  if (!door || !frame) return () => {};

  frame.style.inset = "";
  const wide = window.matchMedia("(min-width: 768px)").matches;
  const W = stage.offsetWidth;
  const H = stage.offsetHeight;
  const top = frame.offsetTop + FRAME_GAP;
  const side = frame.offsetLeft + FRAME_GAP;
  const bottom = H - frame.offsetTop - frame.offsetHeight + FRAME_GAP;

  return (p) => {
    // Fully open at 72%, leaving a beat to stand in the room.
    const e = Math.min(1, p * 1.39);
    const [t, s, b] = [top, side, bottom].map((n) => n * (1 - e));
    const px = (n: number) => `${n.toFixed(1)}px`;
    door.style.clipPath = `inset(${px(t)} ${px(s)} ${px(b)})`;
    frame.style.inset = `${px(t - FRAME_GAP)} ${px(s - FRAME_GAP)} ${px(b - FRAME_GAP)}`;
    if (img) img.style.transform = `scale(${(0.74 + e * 0.26).toFixed(4)})`;
    if (scrim) scrim.style.opacity = e.toFixed(3);
    if (left) {
      left.style.opacity = String(Math.max(0, Math.min(1, 1.6 - e * 2.4)));
      left.style.transform = wide ? `translate3d(${px(-e * 0.3 * W)},0,0)` : `translate3d(0,${px(-e * 0.34 * H)},0)`;
    }
    if (right) {
      // On a phone this one passes the event's details, so it clears early.
      right.style.opacity = String(Math.max(0, Math.min(1, wide ? 1.6 - e * 2.4 : 1 - e * 5)));
      right.style.transform = wide ? `translate3d(${px(e * 0.3 * W)},0,0)` : `translate3d(0,${px(e * 0.4 * H)},0)`;
    }
    if (when) when.style.transform = wide ? `translate3d(0,${px(-e * grow * 38)},0)` : "";
    if (name) name.style.transform = wide ? `scale(${(1 + e * grow).toFixed(4)})` : "";
  };
}

/**
 * The homepage's opening scene. The next event is seen through a door left
 * ajar between "few know." and "fewer enter."; scrolling pushes it open until
 * you are standing in the room.
 *
 * Name, date, price and the booking button are on screen from the first
 * moment and stay put throughout, so nobody has to finish the scroll to book.
 */
export function DoorHero({ event }: { event: StorefrontEvent }) {
  // A long name has less room to grow before it runs off screen.
  const grow = Math.max(0.1, Math.min(1.3, 42 / event.name.length - 1));
  const ref = useScene<HTMLElement>("pin", (el) => openDoor(el, grow), 0);
  const image = event.spotlightImageUrl || event.imageUrl;
  const href = `/campaign/${event.code}/event`;

  return (
    <section ref={ref} className="door-hero" aria-label="Next event">
      <div className="door-hero__stage">
        <h1 className="door-hero__words statement">
          <span className="door-hero__word door-hero__word--l">
            <span>few</span> <span>know.</span>
          </span>{" "}
          <span className="door-hero__word door-hero__word--r">
            <span>fewer</span> <span>enter.</span>
          </span>
        </h1>

        <Link href={href} className="door-hero__door" tabIndex={-1} aria-hidden>
          <span className="door-hero__ajar">
            {image ? (
              <Image src={image} alt="" fill priority sizes="100vw" className="door-hero__img" />
            ) : (
              <span className="absolute inset-0 bg-gradient-to-br from-primary-container to-surface-container-high" />
            )}
            <span className="door-hero__scrim" />
          </span>
        </Link>
        <div className="door-hero__frame" aria-hidden />

        <div
          className="door-hero__info"
          style={{ "--len": event.name.length } as CSSProperties}
        >
          <div className="min-w-0">
            <p className="door-hero__when eyebrow text-primary">
              {event.startDate ? formatEventDateIST(event.startDate, "EEE d MMM · h:mm a") : "Coming soon"}
            </p>
            <p className="door-hero__name font-display font-bold uppercase text-on-surface">{event.name}</p>
            {event.venue && <p className="mt-2 font-ui text-body-sm text-on-surface/75">{event.venue}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-6">
            <p className="hidden font-ui text-body-sm text-on-surface/75 sm:block">
              {event.isPaid ? (
                event.priceAmount != null && (
                  <>
                    From{" "}
                    <span className="font-semibold text-on-surface">₹{event.priceAmount.toLocaleString("en-IN")}</span>
                  </>
                )
              ) : (
                <span className="text-on-surface">Free entry</span>
              )}
            </p>
            <Link href={href} className="btn-door eyebrow">
              {event.isPaid ? "Book tickets" : "Reserve a spot"}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}