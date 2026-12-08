"use client";

import { StorefrontHeader } from "@/components/public/StorefrontHeader";

// Catches anything thrown while loading the direct/full page — most
// commonly the server-side timeout in lib/event-details.ts firing because
// the database took too long to respond — and shows a retry option instead
// of leaving loading.tsx's spinner running forever.
export default function EventDetailsPageError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="min-h-dvh bg-[#F6F0E9]">
      <StorefrontHeader />
      <div className="flex flex-col items-center justify-center gap-4 py-32 text-center">
        <p className="text-sm text-ink-500">{error.message || "Could not load this event."}</p>
        <button
          onClick={reset}
          className="rounded-xl border border-mist-300 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
