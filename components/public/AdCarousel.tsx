"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

type Ad = { id: string; imageUrl: string; mobileImageUrl: string | null; linkUrl: string | null };
export type AdPlacement =
  | "TOP"
  | "AFTER_BROWSE_VIBE"
  | "SCENES_WORTHY_ART"
  | "AFTER_LIVE"
  | "AFTER_UPCOMING"
  | "EVENT_DETAILS";

const AUTOPLAY_MS = 5000;

// Ads for a placement are global and change rarely, but AdCarousel renders on
// several storefront pages — so without this each one re-fetched on navigation.
// Cache per placement for the tab's lifetime (seeded by any server-provided
// initialAds) so a placement's ads are fetched at most once per session.
const adCache = new Map<string, Ad[]>();

/** Renders the rotating banner carousel for a given storefront slot.
 *  "TOP" is the original tall hero carousel under the header; the
 *  between-section placements use a slimmer strip aspect ratio matching a
 *  typical wide banner ad. Ads for a slot come from the admin Advertisements
 *  page — each slot rotates independently and simply doesn't render if no
 *  active ad is assigned to it. */
export function AdCarousel({
  placement = "TOP",
  fill = false,
  initialAds,
}: {
  placement?: AdPlacement;
  // When true, renders edge-to-edge filling whatever sized box the caller
  // wraps it in (e.g. the square "Scenes Worthy" illustration slot) instead
  // of the usual self-contained, max-width, padded banner strip.
  fill?: boolean;
  // When provided (server-fetched for this placement), the carousel renders
  // from it and does NOT fetch on the client — removing a slow, usually-empty
  // round trip on first paint. An empty array is a valid "no ads" value.
  initialAds?: Ad[];
}) {
  const [ads, setAds] = useState<Ad[] | null>(initialAds ?? adCache.get(placement) ?? null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Server already provided the ads for this placement — seed cache, no fetch.
    if (initialAds !== undefined) {
      adCache.set(placement, initialAds);
      return;
    }
    // Already fetched this placement earlier this session — reuse it.
    const cached = adCache.get(placement);
    if (cached) {
      setAds(cached);
      setIndex(0);
      return;
    }
    setAds(null);
    setIndex(0);
    fetch(`/api/public/advertisements?placement=${placement}`)
      .then((r) => r.json())
      .then((d) => {
        const a: Ad[] = d.advertisements || [];
        adCache.set(placement, a);
        setAds(a);
      })
      .catch(() => setAds([]));
  }, [placement, initialAds]);

  useEffect(() => {
    if (!ads || ads.length <= 1 || paused) return;
    timerRef.current = setInterval(() => {
      setIndex((i) => (i + 1) % ads.length);
    }, AUTOPLAY_MS);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [ads, paused]);

  if (!ads || ads.length === 0) return null;

  function go(delta: number) {
    setIndex((i) => (i + delta + ads!.length) % ads!.length);
  }

  const aspectClass =
    placement === "TOP"
      ? "aspect-[16/6] sm:aspect-[16/5]"
      : placement === "AFTER_BROWSE_VIBE"
        ? "aspect-[1900/370]" // wider illustrated banner, e.g. a "Scenes Worthy"-style promo graphic
        : "aspect-[1900/260]";

  return (
    <div
      className={cn(
        "relative",
        fill
          ? "h-full w-full"
          : cn(
              "mx-auto w-full px-4 sm:px-6",
              placement === "TOP" || placement === "AFTER_BROWSE_VIBE" ? "max-w-5xl" : "max-w-[1600px] my-2",
              placement === "TOP" && "mt-4",
              placement === "AFTER_BROWSE_VIBE" && "my-2"
            )
      )}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className={cn(
          "relative overflow-hidden",
          fill
            ? "h-full w-full"
            : placement === "TOP"
              ? "rounded-[26px] shadow-[0px_20px_50px_rgba(0,0,0,0.1)]"
              : "rounded-[20px] shadow-[0px_10px_30px_rgba(0,0,0,0.06)]"
        )}
      >
        <div
          className={cn("flex transition-transform duration-500 ease-out", fill && "h-full")}
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {ads.map((ad) => {
            const imgClass = cn("w-full shrink-0 object-cover", fill ? "h-full" : aspectClass);
            // When the admin has uploaded a dedicated mobile crop, both
            // images render into the DOM and CSS picks which one shows —
            // avoids a client/server hydration mismatch from deciding by
            // viewport width in JS.
            const img = ad.mobileImageUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ad.mobileImageUrl} alt="" className={cn(imgClass, "block sm:hidden")} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ad.imageUrl} alt="" className={cn(imgClass, "hidden sm:block")} />
              </>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ad.imageUrl} alt="" className={imgClass} />
            );
            return (
              <div key={ad.id} className={cn("w-full shrink-0", fill && "h-full")}>
                {ad.linkUrl ? (
                  <a href={ad.linkUrl} target="_blank" rel="noreferrer">
                    {img}
                  </a>
                ) : (
                  img
                )}
              </div>
            );
          })}
        </div>

        {ads.length > 1 && (
          <>
            <button
              onClick={() => go(-1)}
              aria-label="Previous"
              className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface-container/90 text-on-surface shadow-sm backdrop-blur transition-transform hover:scale-105"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={() => go(1)}
              aria-label="Next"
              className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface-container/90 text-on-surface shadow-sm backdrop-blur transition-transform hover:scale-105"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
              {ads.map((ad, i) => (
                <button
                  key={ad.id}
                  onClick={() => setIndex(i)}
                  aria-label={`Go to slide ${i + 1}`}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    i === index ? "w-5 bg-white" : "w-1.5 bg-white/50"
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
