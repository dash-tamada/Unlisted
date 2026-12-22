"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatEventDateIST } from "@/lib/ist-time";
import { Heart, MapPin, Camera } from "lucide-react";
import { cn } from "@/lib/cn";
import { readWishlist, toggleWishlist as toggleWishlistStorage } from "@/lib/wishlist";

export type StorefrontEvent = {
  id: string;
  name: string;
  code: string;
  category: string | null;
  venue: string | null;
  propertyLocationName: string | null;
  subtitle: string | null;
  organizerName: string | null;
  imageUrl: string | null;
  // Dedicated homepage hero image — falls back to imageUrl (and further,
  // server-side) when the admin hasn't set one. Kept separate so the same
  // poster graphic isn't forced onto both the hero carousel and the cards.
  spotlightImageUrl: string | null;
  startDate: string | null;
  endDate: string | null;
  isPaid: boolean;
  priceAmount: number | null;
  photoSearchAvailable?: boolean;
};

export type EventCardVariant = "live" | "upcoming" | "past";

/**
 * `variant` drives the card's status treatment — badge, accent and footer.
 *
 * Written entirely in theme tokens, no literal colours: this same card
 * renders inside the dark homepage AND on the still-light /events and
 * /vibe pages, so anything hardcoded here would be wrong in one of them.
 */
export function EventCard({ event, variant = "upcoming" }: { event: StorefrontEvent; variant?: EventCardVariant }) {
  const [wishlisted, setWishlisted] = useState(false);

  useEffect(() => {
    setWishlisted(readWishlist().has(event.id));
  }, [event.id]);

  function handleToggleWishlist(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setWishlisted(toggleWishlistStorage(event.id));
  }

  return (
    <div
      // No fixed width: this fills whatever container holds it, whether
      // that's a grid cell or a fixed-width rail item.
      data-reveal="slit"
      // MotionRoot may mark this as seen before React has hydrated it.
      suppressHydrationWarning
      className="group flex h-full w-full flex-col"
    >
      <Link href={`/campaign/${event.code}/event`} className="block">
      <div className="slit relative aspect-[3/4] w-full overflow-hidden rounded-card bg-surface-container ring-1 ring-glass-stroke transition-[transform,box-shadow] duration-smooth ease-expo group-hover:-translate-y-1.5 group-hover:shadow-[0_30px_60px_-24px_rgba(10,2,6,0.9)] group-hover:ring-primary/60">
        {event.imageUrl ? (
          // next/image rather than a plain <img>: the source artwork is a
          // 900x1200 JPEG and this renders it at roughly 170-240px wide.
          // Serving the original meant every card downloaded about fifteen
          // times the pixels it could display, and a homepage carrying three
          // rails of them is where most of the load time went. `sizes` is
          // what makes that saving real — without it Next assumes 100vw and
          // picks a source far larger than the card.
          <Image
            src={event.imageUrl}
            alt={event.name}
            fill
            sizes="(min-width: 1024px) 240px, (min-width: 640px) 31vw, 46vw"
            className={cn(
              "object-cover transition-transform duration-slow ease-expo group-hover:scale-[1.06]",
              variant === "past" && "grayscale-[45%] group-hover:grayscale-0"
            )}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary-container to-surface-container-high p-3 text-center font-editorial text-label-md uppercase text-on-primary-container">
            {event.name}
          </div>
        )}

        {/* Scrim only across the lower third — a full-height wash flattens
            the artwork, which on a poster-led card is the whole point. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-surface-container-lowest/95 via-surface-container-lowest/40 to-transparent" />

        {variant === "live" && (
          <span className="eyebrow absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-sm bg-primary px-2 py-1 !text-[9px] !tracking-[0.25em] text-on-primary">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-on-primary" /> Live
          </span>
        )}

        {variant === "past" && (
          <span className="eyebrow absolute left-2.5 top-2.5 rounded-sm border border-glass-stroke bg-surface/90 px-2 py-1 !text-[9px] !tracking-[0.25em] text-on-surface-variant">
            Ended
          </span>
        )}

        {variant !== "past" && (
          <span className="absolute bottom-2.5 left-2.5 font-ui text-label-sm text-on-surface">
            {event.isPaid ? (
              event.priceAmount != null && (
                <>
                  <span className="text-on-surface-variant">From </span>₹{event.priceAmount.toLocaleString("en-IN")}
                </>
              )
            ) : (
              <span className="text-primary">Free</span>
            )}
          </span>
        )}

        <button
          onClick={handleToggleWishlist}
          aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
          className={cn(
            // Always visible on touch, where there is no hover to reveal it.
            "absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-sm border border-glass-stroke bg-surface/90 transition-[color,border-color,transform] duration-quick ease-spring active:scale-90",
            wishlisted
              ? "opacity-100"
              : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          )}
        >
          <Heart
            className={cn(
              "h-4 w-4 transition-colors duration-quick",
              wishlisted ? "fill-primary text-primary" : "text-on-surface-variant"
            )}
          />
        </button>
      </div>

      <div className="slit-after mt-4 min-w-0">
        {event.startDate && (
          <p className="eyebrow !text-[10px] !tracking-[0.3em] text-primary">
            {formatEventDateIST(event.startDate, "EEE · d MMM")}
            {event.category ? <span className="text-on-surface-variant/60"> · {event.category}</span> : null}
          </p>
        )}
        <p className="mt-1.5 line-clamp-2 font-display text-[1.35rem] font-semibold uppercase leading-[1.02] tracking-[0.01em] text-on-surface transition-colors duration-quick group-hover:text-primary">
          {event.name}
        </p>
        {event.venue && (
          <p className="mt-1.5 flex items-center gap-1.5 truncate font-ui text-[12px] text-on-surface-variant">
            <MapPin className="h-3 w-3 shrink-0 text-primary/80" /> {event.venue}
          </p>
        )}
      </div>
      </Link>
      {variant === "past" && (
        <div className="mt-2.5 flex justify-end">
          <Link href={`/campaign/${event.code}/photos`} className="flex items-center gap-1.5 rounded-sm border border-glass-stroke px-3 py-1.5 font-ui text-label-sm text-on-surface-variant transition-colors duration-quick hover:border-primary hover:text-primary">
            <Camera className="h-3.5 w-3.5" /> Find your pics
          </Link>
        </div>
      )}
    </div>
  );
}
