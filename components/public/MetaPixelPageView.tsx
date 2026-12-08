"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Fires a Meta Pixel PageView on every client-side route change.
 *
 * The base Pixel snippet in app/layout.tsx already fires the FIRST
 * PageView the moment fbevents.js loads. That's the only one it will ever
 * fire on its own — unlike GA4's gtag.js (which has "Enhanced measurement"
 * listening for History API changes), Meta's script has no built-in
 * SPA-navigation detection. Next.js App Router navigations never trigger a
 * full page load, so without this, every visit after the first page a
 * visitor lands on would be invisible to Meta.
 *
 * Deliberately reads only the pathname (not search params) — same reason
 * Customer Master's filters read window.location instead of
 * useSearchParams (see app/admin/(shell)/master-data/customers/page.tsx):
 * useSearchParams requires a Suspense boundary around anything that uses
 * it, which this root-layout-mounted component would otherwise force onto
 * every single page in the app.
 */
export function MetaPixelPageView() {
  const pathname = usePathname();
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      // Skip the very first run — the base snippet in layout.tsx already
      // fired this PageView when the script loaded.
      isFirstRender.current = false;
      return;
    }
    window.fbq?.("track", "PageView");
  }, [pathname]);

  return null;
}
