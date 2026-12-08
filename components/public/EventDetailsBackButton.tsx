"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, X } from "lucide-react";

/** Top-left control on the hero image. In the full-page view it's a plain
 *  "back to events" link; in the popup view (intercepted route rendered
 *  over whatever page you clicked from) it closes the overlay via
 *  router.back() instead, since there's an actual page underneath to
 *  return to. */
export function EventDetailsBackButton({ variant }: { variant: "page" | "modal" }) {
  const router = useRouter();

  if (variant === "modal") {
    return (
      <button
        type="button"
        onClick={() => router.back()}
        aria-label="Close"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/50"
      >
        <X className="h-5 w-5" />
      </button>
    );
  }

  return (
    <Link
      href="/events"
      aria-label="Back to events"
      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/50"
    >
      <ChevronLeft className="h-5 w-5" />
    </Link>
  );
}
