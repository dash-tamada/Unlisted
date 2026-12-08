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
      className="group flex h-full w-full flex-col"
    >
      <Link href={`/campaign/${event.code}/event`} className="block">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-card bg-surface-container ring-1 ring-glass-stroke transition-transform duration-smooth ease-expo group-hover:-translate-y-1.5">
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
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-surface-container-lowest/90 to-transparent" />

        {variant === "live" && (
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-primary-container px-2.5 py-1 font-ui text-label-sm uppercase text-on-primary-container">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-on-primary-container" /> Live
          </span>
        )}

        {variant === "past" && (
          <span className="absolute left-2.5 top-2.5 rounded-full border border-glass-stroke bg-glass-fill px-2.5 py-1 font-ui text-label-sm uppercase text-on-surface-variant backdrop-blur">
            Ended
          </span>
        )}

        {variant !== "past" && event.isPaid && event.priceAmount != null && (
          <span className="absolute bottom-2.5 left-2.5 rounded-full border border-glass-stroke bg-glass-fill px-2.5 py-1 font-ui text-label-sm text-on-surface backdrop-blur">
            ₹{event.priceAmount.toLocaleString("en-IN")}
          </span>
        )}

        <button
          onClick={handleToggleWishlist}
          aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
          className={cn(
            // Always visible on touch, where there is no hover to reveal it.
            "absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border border-glass-stroke bg-glass-fill backdrop-blur transition-all duration-quick ease-spring active:scale-90",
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

      <div className="mt-3 flex items-start gap-3">
        {variant !== "past" && event.startDate && (
          <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-full bg-surface-container-high text-center leading-none ring-1 ring-glass-stroke">
            <span className="font-ui text-label-md text-primary">{formatEventDateIST(event.startDate, "d")}</span>
            <span className="mt-0.5 font-ui text-label-sm uppercase text-on-surface-variant">
              {formatEventDateIST(event.startDate, "MMM")}
            </span>
          </span>
        )}
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="line-clamp-2 font-editorial text-label-lg uppercase leading-[1.15] text-on-surface transition-colors duration-quick group-hover:text-primary">
            {event.name}
          </p>
          {event.venue && (
            <p className="mt-1 flex items-center gap-1.5 truncate font-ui text-body-sm text-on-surface-variant">
              <MapPin className="h-3 w-3 shrink-0 text-primary" /> {event.venue}
            </p>
          )}
        </div>
      </div>
      </Link>
      {variant === "past" && (
        <div className="mt-2.5 flex justify-end">
          <Link href={`/campaign/${event.code}/photos`} className="flex items-center gap-1 rounded-lg border border-glass-stroke px-3 py-1.5 font-ui text-label-md text-on-surface-variant transition-colors duration-quick hover:text-on-surface">
            <Camera className="h-3.5 w-3.5" /> Find your pics
          </Link>
        </div>
      )}
    </div>
  );
}
