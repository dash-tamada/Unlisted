"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Minus, Plus, Ticket, AlertCircle, Users2, TicketPercent, X } from "lucide-react";
import { getSessionId, track } from "@/lib/analytics-client";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";
import { bpToPercentString, paiseToRupeeString } from "@/lib/gst";
import { cn } from "@/lib/cn";
import { VenueMap, type VenueMapTicket } from "@/components/public/VenueMap";
import type { LayoutElement } from "@/lib/layout-shapes";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
    // Meta Pixel's global — same declaration as components/public/
    // MetaPixelPageView.tsx, repeated here (TS merges them) since this file
    // fires its own InitiateCheckout event at the moment checkout starts.
    fbq?: (...args: unknown[]) => void;
  }
}

type GroupPackage = { id: string; name: string; personCount: number; normalTotal: number; finalPrice: number; maxPerOrder: number | null };

/** The server-computed price breakdown. Never recomputed client-side — the
 *  browser displays what the server says the order costs, so the number on
 *  screen and the number charged can't drift apart. */
type Pricing = {
  grossListedPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  cgstRateBp: number;
  sgstRateBp: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  totalPaise: number;
  gstApplied: boolean;
  priceIncludedGst: boolean;
};

type TicketTypeListing = {
  id: string;
  name: string;
  description: string | null;
  gst: { applied: boolean; priceIncludesGst: boolean; cgstRateBp: number; sgstRateBp: number };
  currentPhase: {
    id: string;
    name: string;
    price: number;
    remaining: number;
    maxPerOrder: number | null;
    label: string | null;
    groupTicketsEnabled: boolean;
    groupPackages: GroupPackage[];
  } | null;
  nextPhase: { id: string; name: string; startsAt: string; price: number | null; label: string | null } | null;
};

const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/** Native ticket selection + Razorpay Checkout — the in-house replacement
 *  for the EventDesk embed, used when a campaign has its own ticket types
 *  configured (Phase 2) instead of, or before ever having set, an
 *  external embed code. Every "confirmed" state the customer sees here is
 *  only ever reached after the server-side signature check in
 *  /checkout/verify succeeds — see that route's own comment for why the
 *  webhook, not this component, remains the true source of truth. */
export function NativeTicketCheckout({
  code,
  campaignId,
  eventName,
  participant,
  hasIdentity = true,
  onNeedIdentity,
  onLayoutResolved,
}: {
  code: string;
  campaignId: string;
  eventName: string;
  participant: { name: string; mobile: string; email: string; registrationId?: string };
  /** False while we still don't know who the buyer is. Ticket selection
   *  stays fully usable in that state — only the pay action is gated, so a
   *  visitor picks what they want first and is asked to identify themselves
   *  once, at the last possible moment, instead of before they've seen a
   *  single price. Defaults true so any caller that has already registered
   *  its participant behaves exactly as before. */
  hasIdentity?: boolean;
  /** Fired once the tickets response lands, saying whether this event has a
   *  seating map. The page shell around this component needs it to pick a
   *  column width — a ticket list wants a narrow, readable measure, a venue
   *  map wants all the width it can get — and only this component ever
   *  learns which one applies. */
  onLayoutResolved?: (hasLayout: boolean) => void;
  /** Called instead of starting checkout when `hasIdentity` is false. The
   *  caller collects name/mobile (+ OTP) and flips `hasIdentity`; nothing is
   *  reserved until it does, so an abandoned identity step can't strand
   *  inventory. */
  onNeedIdentity?: () => void;
}) {
  const [types, setTypes] = useState<TicketTypeListing[] | null>(null);
  // Null whenever the organiser hasn't enabled a seating layout — which is
  // the default, and keeps this component rendering exactly the ticket list
  // it always has.
  const [layout, setLayout] = useState<{ canvasWidth: number; canvasHeight: number; elements: LayoutElement[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"select" | "paying" | "success" | "error">("select");
  const [payError, setPayError] = useState<string | null>(null);
  // Set as soon as checkout returns an order (free or paid). On success we
  // redirect straight to this order's own ticket page (app/orders/[id]/page.tsx)
  // instead of rendering a second, separate "you're confirmed" card here —
  // that page is already the real, canonical ticket view (QR codes, Booking
  // ID, "Total Paid", the lot), so redirecting to it guarantees this screen
  // and My Bookings can never drift apart or show two different designs
  // for the same order.
  const [orderId, setOrderId] = useState<string | null>(null);
  // The same per-browser visitor id used everywhere else in lib/analytics-client.ts
  // (not a fresh random id per mount) — this is what lets a purchase's
  // PAYMENT_SUCCESS/TICKET_ISSUED events, and later a CHECKIN_SUCCESS at the
  // gate, all join back to this same visitor's earlier EVENT_PAGE_VIEW /
  // TICKET_SELECTED / CHECKOUT_STARTED funnel steps (see the reservation's
  // sessionId, threaded through Order -> Ticket by lib/tickets.ts).
  const sessionIdRef = useRef<string>(getSessionId());
  const viewTracked = useRef(false);

  // Coupon state. `appliedCode` is the code the server most recently accepted
  // — it, not the raw input, is what gets sent to checkout, so a customer who
  // types further characters after applying can't accidentally submit a
  // half-typed code.
  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [pricing, setPricing] = useState<Pricing | null>(null);

  useEffect(() => {
    fetch(`/api/public/campaigns/${code}/tickets`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.ticketTypes) {
          setLoadError(data.error || "Could not load tickets for this event.");
          return;
        }
        setTypes(data.ticketTypes);
        setLayout(data.layout ?? null);
        onLayoutResolved?.(!!(data.layout && data.layout.elements?.length));
        if (data.ticketTypes.length > 0) setSelectedTypeId(data.ticketTypes[0].id);
        if (!viewTracked.current && data.ticketTypes.length > 0) {
          viewTracked.current = true;
          track(campaignId, ANALYTICS_EVENT_TYPES.TICKET_PAGE_VIEW);
        }
      })
      .catch(() => setLoadError("Could not load tickets for this event."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const selectedType = useMemo(() => types?.find((t) => t.id === selectedTypeId) ?? null, [types, selectedTypeId]);
  const activePhase = selectedType?.currentPhase ?? null;
  const selectedGroup = activePhase?.groupPackages.find((g) => g.id === selectedGroupId) ?? null;

  const listedAmount = selectedGroup ? selectedGroup.finalPrice : (activePhase?.price ?? 0) * quantity;
  // Prefer the server's figure; fall back to the listed amount only while the
  // first quote is still in flight, so the button never shows a blank price.
  const payablePaise = pricing?.totalPaise ?? listedAmount * 100;

  /** Asks the server to price the current selection, optionally with a coupon.
   *  This is the only thing that ever sets `pricing` — the client does no tax
   *  or discount arithmetic of its own. */
  const refreshQuote = useCallback(
    async (couponCode: string | null): Promise<boolean> => {
      if (!activePhase) return false;
      setCheckingCoupon(true);
      setCouponError(null);
      try {
        const res = await fetch(`/api/public/campaigns/${code}/coupons/validate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ticketPhaseId: activePhase.id,
            groupTicketPackageId: selectedGroup?.id,
            quantity: selectedGroup ? undefined : quantity,
            couponCode: couponCode || undefined,
            buyerMobile: participant.mobile || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCouponError(data.error || "Could not check that coupon.");
          return false;
        }
        setPricing(data.pricing);
        if (data.couponError) {
          setCouponError(data.couponError.message);
          setAppliedCode(null);
          return false;
        }
        setAppliedCode(data.coupon ? data.coupon.code : null);
        return true;
      } catch {
        setCouponError("Could not check that coupon — please try again.");
        return false;
      } finally {
        setCheckingCoupon(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activePhase?.id, selectedGroupId, quantity, participant.mobile]
  );

  // Re-price whenever the selection changes. A coupon already applied is
  // re-checked against the new selection rather than kept blindly: a
  // "minimum ₹1,000" coupon must fall away if the customer drops to one
  // ticket, and a coupon restricted to VIP must fall away if they switch to
  // General.
  useEffect(() => {
    if (!activePhase) {
      setPricing(null);
      return;
    }
    refreshQuote(appliedCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhase?.id, selectedGroupId, quantity]);

  useEffect(() => {
    if (!activePhase) return;
    track(campaignId, ANALYTICS_EVENT_TYPES.TICKET_SELECTED, { ticketTypeId: selectedType?.id, ticketPhaseId: activePhase.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhase?.id]);

  useEffect(() => {
    if (!selectedGroup || !activePhase) return;
    track(campaignId, ANALYTICS_EVENT_TYPES.GROUP_TICKET_SELECTED, {
      ticketTypeId: selectedType?.id,
      ticketPhaseId: activePhase.id,
      metadata: { groupPackageId: selectedGroup.id, personCount: selectedGroup.personCount },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId]);

  async function handlePay() {
    if (!activePhase) return;
    // Identity gate. Deliberately BEFORE the reservation call: holding seats
    // for someone who may never finish an OTP would take real inventory off
    // sale for the reservation's whole TTL. The selection stays exactly as
    // it is behind the identity step, so returning here is a single tap.
    if (!hasIdentity) {
      setPayError(null);
      onNeedIdentity?.();
      return;
    }
    setPayError(null);
    setPhase("paying");
    track(campaignId, ANALYTICS_EVENT_TYPES.CHECKOUT_STARTED, { ticketTypeId: selectedType?.id, ticketPhaseId: activePhase.id });
    // Meta Pixel's own InitiateCheckout — separate from the track() call
    // above (that's this app's own funnel, shown in Admin -> this event ->
    // Analytics). This one reports to Meta's ad account, so Meta Ads
    // conversion tracking/optimization and retargeting audiences ("started
    // checkout but didn't buy") actually work. `payablePaise` is the
    // server-priced total already computed for the button's own price
    // label — the real amount, coupon/GST included, not the pre-discount
    // listed price.
    window.fbq?.("track", "InitiateCheckout", {
      value: payablePaise / 100,
      currency: "INR",
      content_name: eventName,
      content_ids: [selectedType?.id].filter((id): id is string => !!id),
      content_type: "product",
      num_items: selectedGroup ? selectedGroup.personCount : quantity,
    });
    try {
      const reserveRes = await fetch(`/api/public/campaigns/${code}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketPhaseId: activePhase.id,
          groupTicketPackageId: selectedGroup?.id,
          quantity: selectedGroup ? undefined : quantity,
          sessionId: sessionIdRef.current,
        }),
      });
      const reserveData = await reserveRes.json();
      if (!reserveRes.ok) {
        setPayError(reserveData.error || "Could not reserve tickets.");
        setPhase("select");
        return;
      }

      const checkoutRes = await fetch(`/api/public/campaigns/${code}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId: reserveData.reservationId,
          buyerName: participant.name,
          buyerMobile: participant.mobile,
          buyerEmail: participant.email || undefined,
          eventRegistrationId: participant.registrationId,
          // Only the code travels — the server recomputes the discount from
          // scratch and re-checks every limit before charging anything.
          couponCode: appliedCode || undefined,
        }),
      });
      const checkoutData = await checkoutRes.json();
      if (!checkoutRes.ok) {
        // The coupon was exhausted or expired between previewing and paying.
        // Clear it and re-quote so the customer sees the real (undiscounted)
        // price and an explanation, rather than a generic failure against a
        // total that no longer applies.
        if (checkoutData.couponRejected) {
          setAppliedCode(null);
          setCouponInput("");
          setCouponError(checkoutData.error || "That coupon is no longer available.");
          await refreshQuote(null);
          setPhase("select");
          return;
        }
        setPayError(checkoutData.error || "Could not start checkout.");
        setPhase("select");
        return;
      }

      setOrderId(checkoutData.orderId || null);

      // Nothing to charge (a ₹0 ticket type, or a coupon that discounted the
      // order to zero) — the server already confirmed the booking, issued
      // the tickets, and sent the confirmation SMS without ever creating a
      // Razorpay order, so there's nothing to open a payment gateway for.
      if (checkoutData.free) {
        setPhase("success");
        // Hard redirect, not router.push — same reasoning as the paid path's
        // handler below (see its comment): a customer stuck on "Confirming
        // your ticket…" here is the same symptom even though this path
        // isn't inside Razorpay's callback, so it gets the same fix rather
        // than leaving two different redirect mechanisms for what's
        // otherwise identical post-checkout behavior.
        window.location.href = `/orders/${checkoutData.orderId}`;
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        setPayError("Could not load the payment gateway. Please check your connection and try again.");
        setPhase("select");
        return;
      }

      const razorpay = new window.Razorpay({
        key: checkoutData.keyId,
        amount: checkoutData.amountPaise,
        currency: checkoutData.currency,
        name: eventName,
        order_id: checkoutData.razorpayOrderId,
        prefill: { name: checkoutData.buyerName, contact: checkoutData.buyerMobile, email: checkoutData.buyerEmail || undefined },
        theme: { color: "#521b2d" },
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const verifyRes = await fetch(`/api/public/campaigns/${code}/checkout/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ orderId: checkoutData.orderId, ...response }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setPayError(verifyData.error || "Payment succeeded but we couldn't confirm it — contact support with your payment ID.");
              setPhase("error");
              return;
            }
            setPhase("success");
            // A hard redirect, not router.push — this fires from inside
            // Razorpay Checkout.js's own success callback, not a normal
            // React click handler, and its overlay/iframe closing right at
            // this same moment can interfere with a Next.js client-side
            // route transition (confirmed live: payment + ticket issuance
            // both already succeeded by this point — refreshing the page
            // always showed the real ticket — but the automatic redirect
            // itself was the part getting stuck, leaving the customer
            // staring at "Confirming your ticket…" indefinitely). A full
            // page navigation has no such dependency on React Router state
            // or on what Razorpay's own SDK is doing in the DOM, so it
            // can't get stuck the same way — worth the one extra page load
            // for a transition that only happens once, right after a real
            // payment.
            window.location.href = `/orders/${checkoutData.orderId}`;
          } catch {
            setPayError("Payment succeeded but we couldn't confirm it — contact support with your payment ID.");
            setPhase("error");
          }
        },
        modal: {
          // The customer closed the Razorpay overlay without paying — the
          // one funnel drop-off point only the browser can observe (a
          // server-side hold timeout is tracked separately as
          // CHECKOUT_EXPIRED once/if it actually expires unresolved).
          ondismiss: () => {
            track(campaignId, ANALYTICS_EVENT_TYPES.CHECKOUT_ABANDONED, {
              orderId: checkoutData.orderId,
              ticketPhaseId: activePhase.id,
            });
            setPhase("select");
          },
        },
      });
      razorpay.open();
    } catch {
      setPayError("Something went wrong starting checkout. Please try again.");
      setPhase("select");
    }
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-container px-6 py-12 text-center">
        <AlertCircle className="h-5 w-5 text-danger" />
        <p className="text-sm font-medium text-on-surface">{loadError}</p>
      </div>
    );
  }

  if (types === null) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl bg-surface-container px-6 py-16 text-sm text-on-surface-variant">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading tickets…
      </div>
    );
  }

  if (phase === "success") {
    // Deliberately NOT a second "you're confirmed" card built from scratch
    // here — this event page's own hero banner sits above this component
    // (see the page that renders <NativeTicketCheckout>), and a duplicate
    // ticket card underneath it looked like two different designs for the
    // same ticket depending on whether you'd just paid or came back via My
    // Bookings later. Redirecting straight to the order's own ticket page
    // (app/orders/[id]/page.tsx) means there's exactly one ticket view in
    // the whole app, with no banner above it, and this and My Bookings can
    // never drift apart. The hard redirect above (window.location.href, see
    // its own comment) already kicked the navigation off; this is only
    // what's on screen for the brief moment before it completes.
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface-container px-6 py-16 text-center">
        <Loader2 className="h-5 w-5 animate-spin text-on-surface-variant" />
        <p className="text-sm text-on-surface-variant">Confirming your ticket…</p>
      </div>
    );
  }

  if (types.length === 0 || !selectedType) {
    return (
      <div className="rounded-2xl bg-surface-container px-6 py-12 text-center text-sm text-on-surface-variant">
        Ticket sales for this event haven&apos;t opened yet — check back soon.
      </div>
    );
  }

  // Availability for the map, derived from the SAME listing that drives the
  // ticket buttons below — never from anything stored on the layout. A zone
  // therefore cannot claim a ticket is available when the list says otherwise.
  const mapTickets: VenueMapTicket[] = types.map((t) => ({
    id: t.id,
    name: t.name,
    price: t.currentPhase?.price ?? t.nextPhase?.price ?? null,
    soldOut: !!t.currentPhase && t.currentPhase.remaining <= 0,
    onSale: !!t.currentPhase && t.currentPhase.remaining > 0,
    // No phase running right now, but one is queued up.
    upcoming: !t.currentPhase && !!t.nextPhase,
    // No phase running AND nothing queued — the API still includes the type
    // in this case (see /api/public/campaigns/[code]/tickets) specifically
    // so its zone stays on the map instead of leaving a silent gap in the
    // venue. Never bookable, but still worth showing.
    closed: !t.currentPhase && !t.nextPhase,
  }));

  // Only true once the organiser has actually drawn a seating layout — this
  // is also exactly the flag that used to gate rendering <VenueMap> inline.
  // It now additionally decides the whole shell: with a seat layout, the
  // panel splits into two halves (map left, pricing right); without one,
  // it's the original single stacked column.
  const hasSeatLayout = !!(layout && layout.elements.length > 0);

  // The pay action's label and disabled state, derived once. Two elements
  // render it (an inline button on desktop, a fixed bar on mobile) and they
  // must never disagree about whether checkout is available or what the next
  // tap costs.
  const payDisabled = phase === "paying" || !activePhase || activePhase.remaining <= 0;
  const payLabel = !activePhase
    ? "Unavailable"
    : activePhase.remaining <= 0
    ? "Sold Out"
    : phase === "paying"
    ? payablePaise <= 0
      ? "Confirming\u2026"
      : "Opening payment\u2026"
    : !hasIdentity
    ? // Says what the next tap actually does. Promising "Pay \u20b9X" and then
      // showing a name/OTP form instead is the kind of small lie that makes
      // a checkout feel broken.
      payablePaise <= 0
      ? "Continue"
      : `Continue \u00b7 \u20b9${paiseToRupeeString(payablePaise)}`
    : payablePaise <= 0
    ? "Confirm Free Ticket"
    : `Pay \u20b9${paiseToRupeeString(payablePaise)}`;

  const pricingDetails = (
    <>
      {/* One card per tier rather than a row of pills. With pills you can
          only see the price of whichever tier happens to be selected, so
          comparing "Early Bird vs Phase 1 vs Kids" means clicking through
          them one at a time. Cards put every name, price and inclusion on
          screen at once, which is the actual decision being made here.
          Still gated on more than one tier — a single-tier event is fully
          described by the panel below, and a lone card above it would just
          repeat itself. */}
      {types.length > 1 && (
        <div className="space-y-4">
          {/* Section label with a rule running out to the right edge. The
              rule is what makes this read as a titled section rather than a
              stray line of small caps floating above a stack of boxes. */}
          <div className="flex items-center gap-4">
            <p className="shrink-0 font-ui text-label-sm uppercase tracking-[0.08em] text-on-surface-variant">
              Choose tickets
            </p>
            <span aria-hidden className="h-px flex-1 bg-glass-stroke" />
          </div>

          {types.map((t) => {
            const selected = t.id === selectedTypeId;
            const price = t.currentPhase?.price ?? t.nextPhase?.price ?? null;
            const onSale = !!t.currentPhase;
            // Sold out and not-yet-open are different states and read very
            // differently to someone deciding: one is "too late", the other
            // is "come back". Collapsing both into a disabled button would
            // lose that.
            const soldOut = onSale && t.currentPhase!.remaining <= 0;

            return (
              <div
                key={t.id}
                className={cn(
                  "rounded-xl border bg-surface-container-lowest px-5 py-4 transition-colors",
                  // Selection reads as a slightly firmer edge in the same
                  // neutral family, not a brand-orange outline. At this size
                  // the accent border was the loudest thing on the panel and
                  // pulled the eye away from the prices, which are the
                  // actual comparison being made here.
                  selected ? "border-on-surface/25" : "border-glass-stroke"
                )}
              >
                {/* Name on its own line, then price and action share a row.
                    Pinning the button to the price (rather than centring it
                    against the whole card) keeps it on the same baseline no
                    matter how long the description underneath runs — with a
                    centred button, a two-line description and a one-line one
                    put their buttons at visibly different heights down the
                    stack. */}
                <p className="font-ui text-body-md font-bold text-on-surface">{t.name}</p>

                <div className="mt-2 flex items-center justify-between gap-4">
                  <p className="min-w-0 font-ui text-body-lg font-bold text-on-surface">
                    {price != null ? `₹${price.toLocaleString("en-IN")}` : "—"}
                  </p>

                  {onSale && !soldOut ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTypeId(t.id);
                        setSelectedGroupId(null);
                        setQuantity(1);
                      }}
                      className={cn(
                        "shrink-0 rounded-md px-6 py-2 font-ui text-label-sm font-bold uppercase tracking-[0.06em] transition-colors",
                        selected
                          ? "bg-on-surface text-surface"
                          : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                      )}
                    >
                      {selected ? "Added" : "Add"}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-md bg-surface-container px-5 py-2 font-ui text-label-sm font-bold uppercase tracking-[0.06em] text-on-surface-variant">
                      {soldOut ? "Sold out" : "Soon"}
                    </span>
                  )}
                </div>

                {t.description && (
                  <p className="mt-3.5 whitespace-pre-line border-t border-glass-stroke pt-3 font-ui text-body-sm leading-snug text-on-surface-variant">
                    {t.description}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!activePhase ? (
        <div className="rounded-2xl bg-surface-container px-6 py-10 text-center text-sm text-on-surface-variant">
          {selectedType.nextPhase ? (
            <>
              <p className="font-medium text-on-surface">{selectedType.nextPhase.name} tickets aren&apos;t on sale yet.</p>
              <p className="mt-1">
                Starts{" "}
                {new Date(selectedType.nextPhase.startsAt).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
                {selectedType.nextPhase.price != null ? ` · ₹${selectedType.nextPhase.price}` : ""}
              </p>
            </>
          ) : (
            "This ticket type is currently unavailable."
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-glass-stroke bg-surface-container p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-container/15 text-primary">
                <Ticket className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-on-surface">{activePhase.name}</p>
                {/* Tax-exclusive pricing is disclosed here, on the price
                    itself — a customer discovering at the payment step that
                    the total is 18% higher than advertised is the single
                    most common complaint about ticketing checkouts. */}
                <p className="text-xs text-on-surface-variant">
                  ₹{activePhase.price} per ticket
                  {selectedType.gst.applied && (selectedType.gst.priceIncludesGst ? " (incl. GST)" : " + GST")}
                </p>
              </div>
            </div>
            {activePhase.label && (
              <span className="rounded-full bg-primary-container/15 px-2.5 py-1 text-[11px] font-semibold text-primary">{activePhase.label}</span>
            )}
          </div>

          {selectedType.nextPhase && (
            <p className="mt-2 text-[11px] text-on-surface-variant">
              Next: {selectedType.nextPhase.name}
              {selectedType.nextPhase.price != null ? ` at ₹${selectedType.nextPhase.price}` : ""} — starts{" "}
              {new Date(selectedType.nextPhase.startsAt).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between rounded-xl bg-surface-container-high px-4 py-3">
            <span className="text-sm font-medium text-on-surface">Quantity</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={!!selectedGroup}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-glass-stroke text-on-surface-variant hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-6 text-center text-sm font-semibold text-on-surface">{selectedGroup ? selectedGroup.personCount : quantity}</span>
              <button
                onClick={() => setQuantity((q) => Math.min(activePhase.maxPerOrder ?? 20, q + 1))}
                disabled={!!selectedGroup}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-glass-stroke text-on-surface-variant hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {activePhase.groupTicketsEnabled && activePhase.groupPackages.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-on-surface-variant">
                <Users2 className="h-3.5 w-3.5" /> Group packages
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {activePhase.groupPackages.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedGroupId(selectedGroupId === g.id ? null : g.id)}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                      selectedGroupId === g.id ? "border-primary bg-primary-container/15" : "border-glass-stroke hover:border-primary/40"
                    }`}
                  >
                    <p className="font-semibold text-on-surface">{g.name}</p>
                    <p className="mt-0.5 text-on-surface-variant">
                      <span className="line-through">₹{g.normalTotal}</span> <span className="font-semibold text-primary">₹{g.finalPrice}</span>
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ------------------------------------------------- coupon code */}
          <div className="mt-4">
            {appliedCode ? (
              <div className="flex items-center justify-between rounded-xl border border-success/30 bg-success/5 px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-medium text-on-surface">
                  <TicketPercent className="h-3.5 w-3.5 text-success" />
                  <span className="font-mono">{appliedCode}</span> applied
                  {pricing && pricing.discountPaise > 0 && (
                    <span className="text-success">— ₹{paiseToRupeeString(pricing.discountPaise)} off</span>
                  )}
                </span>
                <button
                  onClick={async () => {
                    setAppliedCode(null);
                    setCouponInput("");
                    await refreshQuote(null);
                  }}
                  className="rounded-lg p-1 text-on-surface-variant hover:bg-white/[0.06] hover:text-on-surface"
                  aria-label="Remove coupon"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  value={couponInput}
                  onChange={(e) => {
                    setCouponInput(e.target.value.toUpperCase().replace(/\s+/g, ""));
                    setCouponError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && couponInput.trim()) refreshQuote(couponInput.trim());
                  }}
                  placeholder="Have a coupon code?"
                  className="min-w-0 flex-1 rounded-xl border border-glass-stroke bg-surface-container px-3.5 py-2.5 font-mono text-sm uppercase text-on-surface placeholder:font-sans placeholder:normal-case placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <button
                  onClick={() => couponInput.trim() && refreshQuote(couponInput.trim())}
                  disabled={!couponInput.trim() || checkingCoupon}
                  className="shrink-0 rounded-xl border border-glass-stroke px-4 py-2.5 text-sm font-medium text-on-surface transition-colors hover:border-primary/40 disabled:opacity-50"
                >
                  {checkingCoupon ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                </button>
              </div>
            )}
            {couponError && <p className="mt-1.5 text-xs text-danger">{couponError}</p>}
          </div>

          {/* --------------------------------------------- price breakdown */}
          {pricing && (
            <dl className="mt-4 space-y-1.5 rounded-xl bg-surface-container-high px-4 py-3 text-xs">
              <div className="flex justify-between text-on-surface-variant">
                <dt>
                  {selectedGroup ? selectedGroup.name : `${quantity} × ₹${activePhase.price}`}
                </dt>
                <dd className="font-mono">₹{paiseToRupeeString(pricing.grossListedPaise)}</dd>
              </div>

              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-success">
                  <dt>Coupon discount</dt>
                  <dd className="font-mono">−₹{paiseToRupeeString(pricing.discountPaise)}</dd>
                </div>
              )}

              {pricing.gstApplied && (
                <>
                  <div className="flex justify-between text-on-surface-variant">
                    <dt>Taxable value</dt>
                    <dd className="font-mono">₹{paiseToRupeeString(pricing.taxableValuePaise)}</dd>
                  </div>
                  <div className="flex justify-between text-on-surface-variant">
                    <dt>CGST ({bpToPercentString(pricing.cgstRateBp)}%)</dt>
                    <dd className="font-mono">₹{paiseToRupeeString(pricing.cgstAmountPaise)}</dd>
                  </div>
                  <div className="flex justify-between text-on-surface-variant">
                    <dt>SGST ({bpToPercentString(pricing.sgstRateBp)}%)</dt>
                    <dd className="font-mono">₹{paiseToRupeeString(pricing.sgstAmountPaise)}</dd>
                  </div>
                </>
              )}

              <div className="flex justify-between border-t border-glass-stroke pt-1.5 text-sm font-semibold text-on-surface">
                <dt>Total payable</dt>
                <dd className="font-mono">₹{paiseToRupeeString(pricing.totalPaise)}</dd>
              </div>
            </dl>
          )}

          {payError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {payError}
            </div>
          )}

          {/* On a phone this button sits below the phase panel, the
              quantity stepper, the coupon box and the tax breakdown — far
              enough down that it is off screen for most of the session.
              Hidden here and re-rendered as a fixed bar at the bottom of the
              viewport instead, which is where a checkout action belongs on a
              small screen. One handler, one disabled rule, two placements. */}
          <button
            onClick={handlePay}
            disabled={payDisabled}
            className="mt-5 hidden min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-primary-container py-3.5 text-base font-semibold text-white shadow-[0_14px_28px_-10px_rgba(255,87,11,0.5)] transition-all active:scale-[0.98] disabled:opacity-60 sm:flex sm:text-sm sm:hover:bg-primary sm:hover:text-on-primary"
          >
            {phase === "paying" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {payLabel}
          </button>
        </div>
      )}
    </>
  );


  // Fixed pay bar, phones only. Mirrors what every ticketing app does on a
  // small screen: the price you are about to be charged and the action that
  // charges it stay on screen while you scroll the options. Uses
  // env(safe-area-inset-bottom) so it clears the home indicator on iOS
  // rather than sitting under it.
  const mobilePayBar = activePhase ? (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-glass-stroke bg-surface-container-lowest px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.25)] sm:hidden">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-ui text-body-sm text-on-surface-variant">
            {selectedGroup ? selectedGroup.name : `${quantity} \u00d7 ${selectedType?.name ?? ""}`}
          </p>
          <p className="truncate font-ui text-body-lg font-bold text-on-surface">
            {payablePaise <= 0 ? "Free" : `\u20b9${paiseToRupeeString(payablePaise)}`}
          </p>
        </div>
        <button
          onClick={handlePay}
          disabled={payDisabled}
          className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-container px-7 text-base font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {phase === "paying" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {activePhase.remaining <= 0 ? "Sold Out" : !hasIdentity ? "Continue" : payablePaise <= 0 ? "Confirm" : "Pay"}
        </button>
      </div>
    </div>
  ) : null;

  // No seat layout: one centred column. Capped narrow rather than filling
  // the page — a ticket card stretched to 1100px puts its name hard against
  // the left edge and its ADD button hard against the right, with a river
  // of empty space between them that makes the two read as unrelated. The
  // cap lives here, not on the page shell, because the seat-layout branch
  // below genuinely wants the full width for its map.
  if (!hasSeatLayout) {
    return (
      <>
        {/* Bottom padding on mobile clears the fixed pay bar — without it
            the last card sits underneath it and looks cut off. */}
        <div className="mx-auto w-full max-w-3xl space-y-4 pb-28 sm:pb-0">{pricingDetails}</div>
        {mobilePayBar}
      </>
    );
  }

  // Seat layout enabled: split the panel into two halves — the map fills
  // the left column, pricing/checkout fills the right.
  //
  // The grid itself gets an explicit, viewport-relative height (`lg:h-*`)
  // rather than leaving it to size from content. Without that, `items-
  // stretch` (grid's default) sizes the row to whichever column is
  // naturally taller — and the pricing column, once its ticket types, group
  // packages, coupon box and price breakdown are all showing, is very
  // often taller than one screen. The map would then stretch to match that
  // full, unbounded height instead of the window's, growing well past what
  // fits on screen and forcing a scroll to see the rest of the venue —
  // which is the opposite of "fit to the window". Bounding the grid instead
  // means both columns are sized to what's actually visible: the map fits
  // itself into that box via its own viewBox math (no CSS zoom, see
  // VenueMap's `fillHeight`), and only the pricing column scrolls
  // internally if its content runs long. The map's own +/- controls are
  // still there for anyone who wants to zoom in past that fit. Below the lg
  // breakpoint there's no spare width for two columns, so it falls back to
  // the same stacked layout as the no-map case (map on top, full width).
  return (
    <div className="grid grid-cols-1 gap-4 lg:h-[70vh] lg:grid-cols-2">
      <VenueMap
        layout={layout!}
        tickets={mapTickets}
        selectedTicketTypeId={selectedTypeId}
        onSelectTicketType={(id) => {
          setSelectedTypeId(id);
          setSelectedGroupId(null);
          setQuantity(1);
        }}
        fillHeight
      />
      <div className="space-y-4 pb-28 sm:pb-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-1">{pricingDetails}</div>
      {mobilePayBar}
    </div>
  );
}
