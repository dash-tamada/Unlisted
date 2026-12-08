"use client";

import { useEffect, useRef } from "react";
import { track } from "@/lib/analytics-client";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";

/** Invisible tracker dropped into the (server-component) event details page
 *  — fires one EVENT_PAGE_VIEW per mount. A separate tiny client component
 *  rather than making EventDetailsContent itself a client component, so the
 *  details page keeps rendering server-side (fast first paint, no
 *  regression to the existing page). The ref guard stops React 18 Strict
 *  Mode's dev-only double-invoke of effects from recording the view twice
 *  on localhost. */
export function AnalyticsPageViewTracker({ campaignId }: { campaignId: string }) {
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    track(campaignId, ANALYTICS_EVENT_TYPES.EVENT_PAGE_VIEW);
  }, [campaignId]);

  return null;
}
