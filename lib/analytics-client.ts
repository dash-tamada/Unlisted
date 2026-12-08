"use client";

import { ANALYTICS_EVENT_TYPES, CLIENT_TRACKABLE_EVENT_TYPES, type AnalyticsEventType } from "./analytics-events";

/** Client-side half of Phase 4 analytics — generates/persists a per-browser
 *  visitor session id, captures UTM + referrer + device info, and posts
 *  events to POST /api/public/analytics/track. Mirrors the localStorage-only
 *  (no account needed) pattern already used by lib/wishlist.ts. */

const SESSION_KEY = "unlistedd_analytics_sid";
const UTM_KEY = "unlistedd_analytics_utm"; // sessionStorage — first-seen-this-tab, not persisted across tabs/visits

type CapturedTouch = {
  source: string | null;
  medium: string | null;
  campaignParam: string | null;
  referrer: string | null;
  trackingLinkId: string | null;
};

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `sid_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Stable per-browser visitor id — created once, reused for the lifetime of
 *  the browser's localStorage (same model as the wishlist, which is also
 *  never scoped per-session/per-tab).
 *
 *  If the current URL carries ?gv_sid=... (stamped on by the /go/[slug]
 *  tracking-link redirect — see app/go/[slug]/route.ts), that id is
 *  adopted instead of whatever was already stored: the visitor arrived via
 *  a tracking link, and the server already logged that click's
 *  TRACKING_LINK_CLICK event under this exact sessionId, so every event
 *  from here on needs to share it for the funnel to actually connect back
 *  to that click. */
export function getSessionId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const fromLink = new URLSearchParams(window.location.search).get("gv_sid");
    if (fromLink) {
      window.localStorage.setItem(SESSION_KEY, fromLink);
      return fromLink;
    }
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const id = randomId();
    window.localStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return randomId();
  }
}

/** UTM params + referrer are only present on the URL of whichever page the
 *  visitor actually landed on — a TICKET_SELECTED event fired two clicks
 *  later has no utm_source in its own URL. Capture once per browser tab
 *  (sessionStorage) the first time any UTM param is seen, and fall back to
 *  it on every later call in that tab so the whole visit attributes to the
 *  same source, matching how AnalyticsSession.first* fields are meant to be
 *  read. */
function captureTouch(): CapturedTouch {
  if (typeof window === "undefined") {
    return { source: null, medium: null, campaignParam: null, referrer: null, trackingLinkId: null };
  }

  const params = new URLSearchParams(window.location.search);
  const fromUrl: CapturedTouch = {
    source: params.get("utm_source"),
    medium: params.get("utm_medium"),
    campaignParam: params.get("utm_campaign"),
    referrer: document.referrer || null,
    trackingLinkId: params.get("gvlink"), // stamped onto the URL by the /go/[slug] tracking-link redirect
  };

  const hasAny = fromUrl.source || fromUrl.medium || fromUrl.campaignParam || fromUrl.trackingLinkId;
  try {
    if (hasAny) {
      window.sessionStorage.setItem(UTM_KEY, JSON.stringify(fromUrl));
      return fromUrl;
    }
    const cached = window.sessionStorage.getItem(UTM_KEY);
    if (cached) return JSON.parse(cached) as CapturedTouch;
  } catch {
    // sessionStorage unavailable (private browsing etc.) — fall through to URL-only values
  }
  return fromUrl;
}

/** The Tracking Link id (gvlink) this visit is attributed to, if the visitor
 *  arrived via a /go/<slug> link — read from the URL or this tab's cached
 *  first-touch (same source captureTouch() uses). Passed at registration so a
 *  REGISTRATION event can attribute registrations per link, the way an Order
 *  would be. Returns null when there's no tracking-link attribution. */
export function getTrackingLinkId(): string | null {
  return captureTouch().trackingLinkId;
}

/** Coarse device/platform/browser detection via user-agent string matching.
 *  Intentionally simple (regex heuristics, no dependency) — good enough for
 *  the spec's "device/platform breakdown" report, not meant to be a
 *  pixel-perfect UA parser. */
function detectDevice(): { deviceType: string; platform: string; browser: string } {
  if (typeof navigator === "undefined") return { deviceType: "DESKTOP", platform: "OTHER", browser: "OTHER" };
  const ua = navigator.userAgent || "";

  let platform = "OTHER";
  if (/android/i.test(ua)) platform = "ANDROID";
  else if (/iphone|ipad|ipod/i.test(ua)) platform = "IOS";

  let deviceType = "DESKTOP";
  if (/ipad|tablet/i.test(ua)) deviceType = "TABLET";
  else if (/mobi|android.*mobile|iphone/i.test(ua)) deviceType = "MOBILE";

  let browser = "OTHER";
  if (/edg\//i.test(ua)) browser = "EDGE";
  else if (/chrome\//i.test(ua) && !/edg\//i.test(ua)) browser = "CHROME";
  else if (/crios\//i.test(ua)) browser = "CHROME";
  else if (/fxios|firefox\//i.test(ua)) browser = "FIREFOX";
  else if (/safari\//i.test(ua) && !/chrome\/|crios\//i.test(ua)) browser = "SAFARI";

  return { deviceType, platform, browser };
}

/** Fires an analytics event. Fire-and-forget by design — a failed/slow
 *  analytics call must never block or error out the page it's called from.
 *  `keepalive: true` lets an event started right before a client-side route
 *  change (e.g. CHECKOUT_STARTED just before Razorpay Checkout opens) still
 *  land instead of getting cancelled. */
export function track(
  campaignId: string,
  eventType: AnalyticsEventType,
  extra?: {
    ticketTypeId?: string | null;
    ticketPhaseId?: string | null;
    orderId?: string | null;
    metadata?: Record<string, unknown> | null;
  }
): void {
  if (typeof window === "undefined") return;
  if (!CLIENT_TRACKABLE_EVENT_TYPES.includes(eventType)) {
    console.error(`[analytics] "${eventType}" is not a client-trackable event type — recorded server-side only.`);
    return;
  }

  const touch = captureTouch();
  const device = detectDevice();

  const payload = {
    campaignId,
    eventType,
    sessionId: getSessionId(),
    source: touch.source,
    medium: touch.medium,
    campaignParam: touch.campaignParam,
    referrer: touch.referrer,
    trackingLinkId: touch.trackingLinkId,
    deviceType: device.deviceType,
    platform: device.platform,
    browser: device.browser,
    ...extra,
  };

  fetch("/api/public/analytics/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Best-effort — a dropped analytics beacon should never surface to the user.
  });
}

export { ANALYTICS_EVENT_TYPES };
