"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";
import { readWishlist, toggleWishlist as toggleWishlistStorage } from "@/lib/wishlist";

/** Standalone wishlist heart for the event details hero — same
 *  localStorage-backed logic as the heart on EventCard/SpotlightHero, just
 *  not nested inside a Link since this page IS the destination. */
export function EventWishlistButton({ id }: { id: string }) {
  const [wishlisted, setWishlisted] = useState(false);

  useEffect(() => {
    setWishlisted(readWishlist().has(id));
  }, [id]);

  return (
    <button
      type="button"
      onClick={() => setWishlisted(toggleWishlistStorage(id))}
      aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/50"
    >
      <Heart className={cn("h-4.5 w-4.5", wishlisted ? "fill-[#b79663] text-[#b79663]" : "text-white")} />
    </button>
  );
}
