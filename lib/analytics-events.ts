/** Phase 4 — the single, standardized list of analytics event type strings
 *  (spec section 18: "Standardize analytics event type names"). Every place
 *  in the app that records an AnalyticsEvent — client pages, checkout
 *  routes, the webhook, the check-in route — imports its event type from
 *  here instead of writing its own string, so a report querying
 *  `eventType: "PAYMENT_SUCCESS"` can never silently miss rows because one
 *  call site typo'd "payment_success" or "PaymentSuccess" instead.
 *
 *  Funnel order (spec section 2): EVENT_PAGE_VIEW -> TICKET_PAGE_VIEW ->
 *  TICKET_SELECTED / GROUP_TICKET_SELECTED -> CHECKOUT_STARTED ->
 *  PAYMENT_INITIATED -> PAYMENT_SUCCESS (or PAYMENT_FAILED /
 *  CHECKOUT_ABANDONED / CHECKOUT_EXPIRED) -> TICKET_ISSUED -> QR_SCANNED ->
 *  CHECKIN_SUCCESS. CHECKOUT_ABANDONED/CHECKOUT_EXPIRED are recorded
 *  server-side (not by the client) — see releaseExpiredReservations() in
 *  lib/ticket-phases.ts — since only the server can know a hold actually
 *  ran out without ever becoming a paid order. */
export const ANALYTICS_EVENT_TYPES = {
  EVENT_PAGE_VIEW: "EVENT_PAGE_VIEW",
  TRACKING_LINK_CLICK: "TRACKING_LINK_CLICK",
  TICKET_PAGE_VIEW: "TICKET_PAGE_VIEW",
  TICKET_SELECTED: "TICKET_SELECTED",
  GROUP_TICKET_SELECTED: "GROUP_TICKET_SELECTED",
  CHECKOUT_STARTED: "CHECKOUT_STARTED",
  PAYMENT_INITIATED: "PAYMENT_INITIATED",
  PAYMENT_SUCCESS: "PAYMENT_SUCCESS",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  CHECKOUT_ABANDONED: "CHECKOUT_ABANDONED",
  CHECKOUT_EXPIRED: "CHECKOUT_EXPIRED",
  TICKET_ISSUED: "TICKET_ISSUED",
  QR_SCANNED: "QR_SCANNED",
  CHECKIN_SUCCESS: "CHECKIN_SUCCESS",
} as const;

export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[keyof typeof ANALYTICS_EVENT_TYPES];

/** Events fired directly by a browser (via lib/analytics-client.ts's
 *  track()) hitting POST /api/public/analytics/track. Everything else in
 *  ANALYTICS_EVENT_TYPES is recorded server-side only (from a route or
 *  lib/ticket-phases.ts) — keeping this list explicit stops the public
 *  ingestion route from ever being used to forge a server-only event like
 *  PAYMENT_SUCCESS or CHECKIN_SUCCESS from the client.
 *
 *  CHECKOUT_ABANDONED is client-trackable specifically for the moment the
 *  customer dismisses the Razorpay Checkout overlay without paying (see
 *  NativeTicketCheckout.tsx's modal.ondismiss) — only the browser can
 *  observe that. A hold that times out with no such dismissal (customer
 *  never even opened Checkout, or closed the tab entirely) is instead
 *  caught server-side as CHECKOUT_EXPIRED by releaseExpiredReservations().
 */
export const CLIENT_TRACKABLE_EVENT_TYPES: AnalyticsEventType[] = [
  ANALYTICS_EVENT_TYPES.EVENT_PAGE_VIEW,
  ANALYTICS_EVENT_TYPES.TICKET_PAGE_VIEW,
  ANALYTICS_EVENT_TYPES.TICKET_SELECTED,
  ANALYTICS_EVENT_TYPES.GROUP_TICKET_SELECTED,
  ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED,
  ANALYTICS_EVENT_TYPES.CHECKOUT_ABANDONED,
];
