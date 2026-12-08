"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Event Partner Analytics — inits the CAMPAIGN OWNER'S OWN Meta Pixel ID
 * (Organization.metaPixelId, set in Settings -> Analytics & Tracking) on
 * this one campaign's pages, in addition to the platform's own pixel from
 * app/layout.tsx (NEXT_PUBLIC_META_PIXEL_ID, which keeps firing everywhere
 * unchanged).
 *
 * Meta's fbq supports multiple simultaneously-inited pixels: once a second
 * pixel ID has been fbq('init', ...)'d, every later plain fbq('track', ...)
 * call anywhere on the page (MetaPixelPageView's route-change PageView,
 * NativeTicketCheckout's InitiateCheckout) automatically reports to BOTH
 * pixels — no changes needed at those call sites. This component only
 * decides WHICH pages get a second pixel added (this campaign's — event
 * details, and checkout when it opens on the same page) and fires that
 * first PageView itself, since the platform's own bootstrap script in
 * layout.tsx already fired ITS PageView before this component ever mounts.
 *
 * Uses fbq('trackSingle', ...) for that one call, deliberately NOT plain
 * fbq('track', ...) — otherwise the partner's very first PageView would
 * double as a duplicate, mistimed PageView replayed on the platform's own
 * pixel too (which already correctly counted its own first PageView from
 * layout.tsx's base snippet the instant fbevents.js loaded).
 *
 * Renders nothing. Mount once per campaign's public pages, gated on that
 * campaign's organization having a metaPixelId set — a campaign with no
 * organization, or an organization with no pixel configured, should never
 * cause this to run at all (there'd be nothing valid to init).
 */
export function PartnerPixelTracker({ pixelId }: { pixelId: string }) {
  const initedFor = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Defense in depth: the write path (PATCH /api/organizations/me) already
    // rejects anything but a plain digit string, but this value still ends
    // up as a literal argument to fbq(...) on a public page, so re-check it
    // here too rather than trusting the DB round-trip unconditionally.
    if (!/^\d{5,20}$/.test(pixelId)) return;
    if (initedFor.current === pixelId) return;
    initedFor.current = pixelId;

    // Bootstraps window.fbq if the platform pixel is unset (so no base
    // snippet in layout.tsx ever ran) — Meta's own snippet, verbatim,
    // short-circuits itself via `if(f.fbq)return` when fbq already exists,
    // so it's always safe to run this even when the platform pixel already
    // set fbq up.
    /* eslint-disable */
    (function (f: any, b: Document, e: string, v: string, n: any, t: any, s: any) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = "2.0";
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js", undefined, undefined, undefined);
    /* eslint-enable */

    window.fbq?.("init", pixelId);
    window.fbq?.("trackSingle", pixelId, "PageView");
  }, [pixelId]);

  return null;
}
