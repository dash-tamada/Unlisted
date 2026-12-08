"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Booking bar that appears once the hero's own CTA has scrolled away.
 *
 * Driven by an IntersectionObserver on a zero-height sentinel rather than a
 * scroll listener with a pixel threshold: the hero's height changes with
 * viewport width and with how long the event's title wraps, so any hardcoded
 * offset would be wrong on most screens. Watching the actual element means
 * the bar appears exactly when the real button leaves view.
 */
export function EventStickyBar({
  code,
  priceLabel,
  perPerson,
  ctaLabel,
  disabledLabel,
}: {
  code: string;
  priceLabel: string;
  perPerson: boolean;
  /** Null when booking isn't open — the bar then shows disabledLabel. */
  ctaLabel: string | null;
  disabledLabel: string;
}) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {/* Sits directly after the hero CTA in the document, so "has the hero
          scrolled past" needs no measurement. */}
      <div ref={sentinelRef} aria-hidden className="h-px w-full" />

      <div
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface/95 backdrop-blur transition-transform duration-smooth ease-expo",
          // Translated rather than unmounted: a bar that mounts on scroll
          // can't animate in, and toggling display would make the CTA
          // disappear from the tab order unpredictably.
          visible ? "translate-y-0" : "translate-y-full"
        )}
        // Cleared for the iPhone home indicator, which otherwise sits on top
        // of the button.
        style={{ paddingBottom: "max(0px, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="font-ui text-label-sm uppercase text-on-surface-variant">From</p>
            <p className="truncate font-editorial text-headline-sm text-on-surface">
              {priceLabel}
              {perPerson && <span className="ml-1 font-ui text-body-sm text-on-surface-variant">per person</span>}
            </p>
          </div>

          {ctaLabel ? (
            <Link
              href={`/campaign/${code}/event/register`}
              tabIndex={visible ? undefined : -1}
              className="shrink-0 rounded-full bg-on-surface px-7 py-3.5 font-ui text-label-lg text-surface transition-transform duration-quick ease-spring hover:scale-[1.03] active:scale-95"
            >
              {ctaLabel}
            </Link>
          ) : (
            <span className="shrink-0 rounded-full bg-surface-container px-6 py-3.5 font-ui text-label-lg text-on-surface-variant">
              {disabledLabel}
            </span>
          )}
        </div>
      </div>
    </>
  );
}
