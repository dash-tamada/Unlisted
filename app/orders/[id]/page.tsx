"use client";

/** Persistent "your ticket" view for a native ticket purchase (Order +
 *  Ticket rows from lib/tickets.ts, ticket types/phases with real pricing —
 *  distinct from the older, registration-only ticket at
 *  /campaign/[code]/event/success). Reachable any time via the order's own
 *  cuid — this is what the post-purchase confirmation SMS links to (see
 *  lib/tickets.ts#finalizePaidOrder and lib/slug.ts#orderPublicUrl) and
 *  what /bookings links to for a purchased ticket, so a buyer can always
 *  get back to their QR without needing the app's in-memory checkout state,
 *  which is lost the moment they navigate away or refresh. Mirrors the
 *  visual language of the event-registration success page (same ink-/mist-
 *  palette, same "ticket stub" card) since both are part of the same
 *  "your ticket" page family.
 *
 *  Also where a buyer cancels their own booking — self-service, up to 24
 *  hours before the event, refunded via Razorpay minus the platform's
 *  configured gateway-fee deduction (Admin -> Settings -> Cancellations &
 *  Refunds). See app/api/public/orders/[id]/cancel/route.ts and
 *  lib/refunds.ts#cancelOrder for the actual rules — this page only ever
 *  shows/hides the button based on what the server already decided
 *  (`cancellable`) and reports whatever the server did; it doesn't make
 *  the 24-hour judgment call itself. */

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import {
  Download,
  Loader2,
  Calendar,
  MapPin,
  ShieldCheck,
  Ticket as TicketIcon,
  XCircle,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { ShareButton } from "@/components/public/ShareButton";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";

declare global {
  interface Window {
    // Same Meta Pixel global as components/public/MetaPixelPageView.tsx and
    // NativeTicketCheckout.tsx (TS merges the three declarations) — this
    // page fires the Purchase event, since it's the one page every paid
    // order lands on right after Razorpay's handler redirects here (see
    // NativeTicketCheckout.tsx's hard `window.location.href` redirect) and
    // is also reachable later from My Bookings, hence the once-per-order
    // localStorage guard below.
    fbq?: (...args: unknown[]) => void;
  }
}

type OrderResult = {
  status: string;
  orderId: string;
  buyerName: string;
  quantity?: number;
  totalPaise?: number;
  ticketTypeName?: string;
  ticketPhaseName?: string;
  cancellable?: boolean;
  cancelledAt?: string | null;
  refundInitiatedPaise?: number | null;
  refundStatus?: "NOT_APPLICABLE" | "INITIATED" | "PROCESSING" | "REFUNDED" | "FAILED";
  refundAmountPaise?: number | null;
  refundPreview?: { totalPaise: number; feePaise: number; refundPaise: number } | null;
  cancelReason?: string | null;
  tickets?: { id: string; uniqueCode: string; gateName?: string | null }[];
  pendingReschedule?: {
    previousStartDate: string | null;
    previousVenue: string | null;
    newStartDate: string;
    newVenue: string | null;
    venueChanged: boolean;
  } | null;
  campaign: {
    name: string;
    code: string;
    organizerName: string | null;
    imageUrl: string | null;
    venue: string | null;
    startDate: string | null;
    cancelled?: boolean;
  };
};

// Keyed by Refund.reason (see lib/refunds.ts) — lets the cancelled-order
// state below say something more useful than a bare "Booking cancelled"
// when the cancellation wasn't the buyer's own doing.
const CANCEL_REASON_COPY: Record<string, { heading: string; body: (eventName: string) => string }> = {
  EVENT_CANCELLED: {
    heading: "Event cancelled",
    body: (name) => `${name} was cancelled by the organiser. Your booking was refunded in full.`,
  },
  EVENT_POSTPONED_CUSTOMER_REFUND: {
    heading: "Refund processed",
    body: (name) => `You chose a full refund after ${name} was rescheduled.`,
  },
};

// Spec's exact refund-status vocabulary (section 6): Not Applicable /
// Refund Initiated / Processing / Refunded / Refund Failed.
const REFUND_STATUS_META: Record<
  NonNullable<OrderResult["refundStatus"]>,
  { label: string; tone: "live" | "draft" | "neutral" | "gold" | "danger" }
> = {
  NOT_APPLICABLE: { label: "Not Applicable", tone: "neutral" },
  INITIATED: { label: "Refund Initiated", tone: "gold" },
  PROCESSING: { label: "Processing", tone: "gold" },
  REFUNDED: { label: "Refunded", tone: "live" },
  FAILED: { label: "Refund Failed", tone: "danger" },
};

function OrderTicketContent({ id }: { id: string }) {
  const [result, setResult] = useState<OrderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedInMobile, setSignedInMobile] = useState<string | null>(null);
  // Which ticket's QR is open in the full-size slideshow modal below — null
  // means closed. An index (not a ticket id) so Prev/Next can move through
  // result.tickets in order without needing a second lookup.
  const [qrModalIndex, setQrModalIndex] = useState<number | null>(null);

  function load() {
    fetch(`/api/public/orders/${id}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          // A CANCEL_PENDING order still returns an error status here — but
          // it's a transient one, so keep polling instead of getting stuck
          // showing a dead end.
          setError(data.error || "Could not load this order.");
          if (data.status === "CANCEL_PENDING") setTimeout(load, 3000);
          return;
        }
        setError(null);
        setResult(data);
      })
      .catch(() => setError("Could not load this order."));
  }

  useEffect(() => {
    load();
    fetch("/api/public/auth/me")
      .then((r) => r.json())
      .then((d) => setSignedInMobile(d.signedIn ? d.mobile : null))
      .catch(() => setSignedInMobile(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Meta Pixel Purchase — fired here rather than inside the Razorpay
  // handler in NativeTicketCheckout.tsx, because that handler's own comment
  // explains why it does a hard `window.location.href` redirect straight to
  // this page: a full navigation can cut off an in-flight fbq() call before
  // Meta's script finishes sending it. Landing on this page and firing once
  // it has loaded the real order is reliable either way.
  //
  // This page is also what "My Bookings" links to for a ticket bought days
  // or weeks ago, so a plain "fire on mount" would re-report the same
  // purchase to Meta every time the buyer reopens it — the localStorage
  // flag makes it fire at most once per order, per browser.
  useEffect(() => {
    if (!result || result.status === "CANCELLED") return;
    const key = `fbq_purchase_${result.orderId}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch {
      // localStorage unavailable (private browsing etc.) — fall through and
      // fire anyway rather than silently dropping a real purchase event.
    }
    window.fbq?.("track", "Purchase", {
      value: (result.totalPaise ?? 0) / 100,
      currency: "INR",
      content_name: result.campaign.name,
      content_ids: [result.orderId],
      content_type: "product",
      num_items: result.tickets?.length ?? result.quantity ?? 1,
    });
  }, [result]);

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <StorefrontHeader />
        <div className="flex flex-1 items-center justify-center px-4 text-center">
          <p className="text-sm text-on-surface-variant">{error}</p>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <StorefrontHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-on-surface-variant/40" />
        </div>
      </div>
    );
  }

  const { campaign } = result;
  const dateLabel = campaign.startDate ? format(new Date(campaign.startDate), "EEE, d MMM yyyy | h:mm a") : null;

  if (result.status === "CANCELLED") {
    const refundAmountPaise = result.refundAmountPaise ?? result.refundInitiatedPaise ?? null;
    const refundRupees = refundAmountPaise != null ? (refundAmountPaise / 100).toFixed(2) : null;
    const refundStatus = result.refundStatus ?? "NOT_APPLICABLE";
    const meta = REFUND_STATUS_META[refundStatus];
    const reasonCopy = result.cancelReason ? CANCEL_REASON_COPY[result.cancelReason] : null;
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <StorefrontHeader />
        <div className="flex flex-1 items-center justify-center px-4 py-[max(2rem,env(safe-area-inset-top))]">
          <div className="w-full max-w-md rounded-3xl bg-surface-container-lowest p-6 text-center shadow-[0_20px_50px_rgba(15,20,32,0.14)] sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-container-high">
              <XCircle className="h-7 w-7 text-on-surface-variant" />
            </div>
            <h1 className="mt-4 font-display text-xl font-semibold text-on-surface">{reasonCopy?.heading ?? "Booking cancelled"}</h1>
            <p className="mt-1.5 text-sm text-on-surface-variant">
              {reasonCopy
                ? reasonCopy.body(campaign.name)
                : `Your booking for ${campaign.name} was cancelled${
                    result.cancelledAt ? ` on ${format(new Date(result.cancelledAt), "d MMM yyyy, h:mm a")}` : ""
                  }.`}
            </p>
            {refundStatus !== "NOT_APPLICABLE" && (
              <div className="mt-4 space-y-2 rounded-xl bg-surface-container px-4 py-3 text-left text-sm text-on-surface">
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Refund Status</span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                {refundRupees && (
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant">Refund Amount</span>
                    <span className="font-semibold text-on-surface">₹{refundRupees}</span>
                  </div>
                )}
                {refundStatus === "PROCESSING" && (
                  <p className="pt-1 text-xs text-on-surface-variant">Allow a few business days for it to reflect in your original payment method.</p>
                )}
                {refundStatus === "FAILED" && (
                  <p className="pt-1 text-xs text-danger">
                    We hit a snag processing this refund — our team has been notified and will retry it shortly.
                  </p>
                )}
              </div>
            )}
            <Link href={`/campaign/${campaign.code}/event`} className="mt-5 block text-sm font-medium text-[#521B2D] hover:underline">
              Back to event details
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const rupees = result.totalPaise != null ? (result.totalPaise / 100).toFixed(2) : "0.00";
  // Only the account that actually paid can cancel — matches what the
  // cancel endpoint itself enforces server-side (see its own comment); this
  // is purely so the button doesn't appear at all for someone who merely
  // has the link (a forwarded screenshot, a shared SMS).
  const canCancel = !!result.cancellable && !!signedInMobile;

  return (
    <div className="min-h-dvh bg-background">
      <StorefrontHeader />
      <div className="px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="w-10" />
          <h1 className="font-display text-lg font-semibold text-on-surface">Your Ticket</h1>
          <ShareButton title={`My ticket — ${campaign.name}`} light />
        </div>

        {result.pendingReschedule && (
          <ReschedulePendingBanner
            orderId={id}
            pendingReschedule={result.pendingReschedule}
            signedInMobile={signedInMobile}
            totalPaise={result.totalPaise ?? 0}
            onResponded={load}
          />
        )}

        <div className="relative overflow-visible rounded-3xl bg-surface-container-lowest shadow-[0_20px_50px_rgba(15,20,32,0.14)]">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:p-6">
            <div className="h-40 w-full shrink-0 overflow-hidden rounded-2xl bg-surface-container-high sm:h-32 sm:w-32">
              {campaign.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={campaign.imageUrl} alt={campaign.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#7A2E45] to-[#521B2D] text-xs font-medium text-white/80">
                  {campaign.name}
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-semibold leading-snug text-on-surface">{campaign.name}</h2>
              {campaign.organizerName && (
                <p className="mt-0.5 text-sm text-on-surface-variant">
                  Presented by <span className="font-medium text-[#521B2D]">{campaign.organizerName}</span>
                </p>
              )}

              <div className="mt-3 space-y-2">
                {dateLabel && (
                  <div className="flex items-center gap-2 text-sm text-on-surface">
                    <Calendar className="h-4 w-4 shrink-0 text-on-surface-variant" /> {dateLabel}
                  </div>
                )}
                {campaign.venue && (
                  <div className="flex items-center gap-2 text-sm text-on-surface">
                    <MapPin className="h-4 w-4 shrink-0 text-on-surface-variant" /> {campaign.venue}
                  </div>
                )}
              </div>
            </div>
          </div>

          <Link
            href={`/campaign/${campaign.code}/event`}
            className="mx-5 block rounded-full bg-surface-container-high py-2.5 text-center text-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-high sm:mx-6"
          >
            Tap for event details & more actions
          </Link>

          {/* Perforated tear line */}
          <div className="relative my-5 flex items-center">
            {/* The notches punch the ticket's edge by painting a disc in
                the PAGE colour over the card. That has to be the page token,
                not a literal — hardcoded cream, it stayed cream on a dark
                phone and read as two stray dots stuck to the ticket. */}
            <div className="absolute -left-3 h-6 w-6 rounded-full bg-background sm:-left-[18px]" />
            <div className="w-full border-t-2 border-dashed border-glass-stroke" />
            <div className="absolute -right-3 h-6 w-6 rounded-full bg-background sm:-right-[18px]" />
          </div>

          <div className="px-5 pb-2 sm:px-6">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-glass-stroke bg-surface-container p-4 text-sm">
              <div>
                <p className="text-xs text-on-surface-variant">Entry Type</p>
                <p className="mt-0.5 font-semibold text-on-surface">{result.ticketTypeName}</p>
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">Quantity</p>
                <p className="mt-0.5 font-semibold text-on-surface">{result.tickets?.length ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">Ticket Holder</p>
                <p className="mt-0.5 font-semibold text-on-surface">{result.buyerName}</p>
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">Booking ID</p>
                <p className="mt-0.5 font-mono font-semibold uppercase text-on-surface">{result.orderId.slice(-8)}</p>
              </div>
            </div>
          </div>

          <div className="space-y-3 px-5 py-5 sm:px-6">
            {(result.tickets ?? []).map((t, i) => (
              <div key={t.id} className="flex items-center gap-4 rounded-xl border border-glass-stroke p-3">
                <button
                  type="button"
                  onClick={() => setQrModalIndex(i)}
                  // Explicit white, not a theme token. A QR needs a light
                  // quiet zone to scan reliably, so the code itself is
                  // rendered white-backed at every theme (see lib/qrcode.ts)
                  // — giving its frame the same white means the pad reads as
                  // part of the ticket rather than a white rectangle butting
                  // against a dark card.
                  className="shrink-0 rounded-xl border border-glass-stroke bg-white p-1.5 transition-opacity hover:opacity-75"
                  aria-label={`View QR code for ticket ${t.uniqueCode} full size`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/public/tickets/${t.id}/qrcode`} alt={`QR code for ticket ${t.uniqueCode}`} className="h-20 w-20" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-on-surface-variant">Ticket ID</p>
                  <p className="truncate font-mono text-base font-semibold tracking-wide text-on-surface">{t.uniqueCode}</p>
                  {t.gateName && (
                    <p className="mt-0.5 truncate text-xs text-on-surface-variant">
                      Gate: <span className="font-semibold text-on-surface">{t.gateName}</span>
                    </p>
                  )}
                </div>
                <a
                  href={`/api/public/tickets/${t.id}/qrcode?download=1`}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#521B2D]/30 px-3 py-1.5 text-xs font-semibold text-[#521B2D] transition-colors hover:bg-primary-container/10"
                >
                  <Download className="h-3.5 w-3.5" /> Save
                </a>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-glass-stroke bg-primary/10 px-5 py-3 sm:px-6">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#521B2D]" />
            <p className="text-xs text-on-surface">Present a QR code — or its code above — at the door. Each ticket can only be used once.</p>
          </div>

          <div className="flex items-center justify-between border-t border-glass-stroke px-5 py-4 sm:px-6">
            <p className="text-sm font-semibold text-on-surface">Total Paid</p>
            <p className="text-lg font-bold text-on-surface">₹{rupees}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-on-surface-variant">
          <TicketIcon className="h-3.5 w-3.5" /> Show a QR at entry
        </div>

        {result.cancellable === false && (
          <p className="mt-4 rounded-xl bg-surface-container px-4 py-3 text-center text-xs text-on-surface-variant">
            Cancellation period has ended. Tickets can only be cancelled at least 24 hours before the event.
          </p>
        )}

        {result.cancellable && !signedInMobile && (
          <p className="mt-4 text-center text-xs text-on-surface-variant">Sign in from My Bookings to cancel this booking.</p>
        )}

        {canCancel && (
          <CancelBookingSection
            orderId={id}
            isFree={!result.totalPaise}
            refundPreview={result.refundPreview ?? null}
            onCancelled={load}
          />
        )}
      </div>

      {qrModalIndex !== null && result.tickets && result.tickets.length > 0 && (
        <TicketQrModal tickets={result.tickets} index={qrModalIndex} onClose={() => setQrModalIndex(null)} onNavigate={setQrModalIndex} />
      )}
      </div>
    </div>
  );
}

/** Full-size QR view for a single ticket, opened by tapping its thumbnail
 *  on the ticket page above. Built as its own slideshow (not just a bigger
 *  static image) because a booking commonly holds more than one ticket —
 *  swiping/tapping through them here is faster at the door than closing the
 *  modal and re-opening the next ticket's thumbnail. Reuses the shared
 *  Modal shell (same overlay/close behavior as CancelBookingSection's
 *  modal below) rather than a bespoke full-bleed lightbox, since a
 *  fixed-width card is already plenty of room for a QR code and this way
 *  there's only one modal visual language on the page. */
function TicketQrModal({
  tickets,
  index,
  onClose,
  onNavigate,
}: {
  tickets: { id: string; uniqueCode: string; gateName?: string | null }[];
  index: number;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}) {
  const ticket = tickets[index];
  const touchStartXRef = useRef<number | null>(null);
  const hasPrev = index > 0;
  const hasNext = index < tickets.length - 1;

  function go(delta: number) {
    const next = index + delta;
    if (next < 0 || next >= tickets.length) return;
    onNavigate(next);
  }

  // Arrow-key navigation for desktop — swipe (below) and the Prev/Next
  // buttons cover mobile/pointer input.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (!ticket) return null;

  return (
    <Modal open onClose={onClose} title={tickets.length > 1 ? `Ticket ${index + 1} of ${tickets.length}` : "Ticket QR Code"}>
      <div
        className="flex flex-col items-center gap-4"
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          touchStartXRef.current = null;
          if (startX == null) return;
          const endX = e.changedTouches[0]?.clientX;
          if (endX == null) return;
          const deltaX = endX - startX;
          // 40px is a deliberately low bar — this is a slide-through-tickets
          // gesture inside an already-open modal, not a dismiss gesture, so
          // it should feel responsive rather than requiring a big swipe.
          if (Math.abs(deltaX) > 40) go(deltaX > 0 ? -1 : 1);
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={ticket.id}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-3"
          >
            {/* White for the same reason as the thumbnail above: the code
                must keep its light quiet zone to stay scannable. */}
            <div className="rounded-2xl border border-glass-stroke bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/public/tickets/${ticket.id}/qrcode`}
                alt={`QR code for ticket ${ticket.uniqueCode}`}
                className="h-56 w-56"
              />
            </div>
            <p className="font-mono text-base font-semibold tracking-wide text-on-surface">{ticket.uniqueCode}</p>
            {ticket.gateName && (
              <p className="text-xs text-on-surface-variant">
                Gate: <span className="font-semibold text-on-surface">{ticket.gateName}</span>
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        {tickets.length > 1 && (
          <div className="flex w-full items-center justify-between">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={!hasPrev}
              className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-on-surface-variant transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <div className="flex items-center gap-1.5">
              {tickets.map((t, i) => (
                <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${i === index ? "bg-primary-container" : "bg-surface-container-high"}`} />
              ))}
            </div>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={!hasNext}
              className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-on-surface-variant transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-30"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <a
          href={`/api/public/tickets/${ticket.id}/qrcode?download=1`}
          className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[#521B2D]/30 px-3 py-2 text-sm font-semibold text-[#521B2D] transition-colors hover:bg-primary-container/10"
        >
          <Download className="h-4 w-4" /> Save this QR
        </a>
      </div>
    </Modal>
  );
}

/** Shown on a PAID order's ticket page when the organiser has rescheduled
 *  the event and this buyer hasn't yet said whether they're still coming —
 *  see app/api/public/orders/[id]/route.ts's `pendingReschedule` (only
 *  present while this order's rescheduleId matches the campaign's latest
 *  CampaignReschedule and rescheduleDecision is still null).
 *
 *  Accept needs no sign-in — same "unguessable id is the access control"
 *  bar as viewing the order itself, since it doesn't move money. Decline
 *  moves a full refund, so it's gated the same way Cancel Ticket is (see
 *  app/api/public/orders/[id]/reschedule-response/route.ts's own comment). */
function ReschedulePendingBanner({
  orderId,
  pendingReschedule,
  signedInMobile,
  totalPaise,
  onResponded,
}: {
  orderId: string;
  pendingReschedule: NonNullable<OrderResult["pendingReschedule"]>;
  signedInMobile: string | null;
  totalPaise: number;
  onResponded: () => void;
}) {
  const [declineOpen, setDeclineOpen] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function respond(action: "ACCEPT" | "DECLINE") {
    const setBusy = action === "ACCEPT" ? setAccepting : setDeclining;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/orders/${orderId}/reschedule-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not record your response.");
        return;
      }
      setDeclineOpen(false);
      onResponded();
    } catch {
      setError("Could not record your response — please try again.");
    } finally {
      setBusy(false);
    }
  }

  const prevDateLabel = pendingReschedule.previousStartDate
    ? format(new Date(pendingReschedule.previousStartDate), "EEE, d MMM yyyy | h:mm a")
    : null;
  const newDateLabel = format(new Date(pendingReschedule.newStartDate), "EEE, d MMM yyyy | h:mm a");
  const rupees = (totalPaise / 100).toFixed(2);

  return (
    <>
      <div className="mb-5 rounded-2xl border border-gold-400/40 bg-gold-400/10 p-4 sm:p-5">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          <div>
            <p className="text-sm font-semibold text-on-surface">This event has been rescheduled</p>
            <p className="mt-1 text-xs text-on-surface-variant">
              {prevDateLabel ? <>Originally {prevDateLabel}. </> : null}
              Now <span className="font-medium text-on-surface">{newDateLabel}</span>
              {pendingReschedule.venueChanged && pendingReschedule.newVenue ? (
                <>
                  {" "}
                  at <span className="font-medium text-on-surface">{pendingReschedule.newVenue}</span>
                </>
              ) : null}
              .
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs text-on-surface-variant">
          Let us know if you can still make it — or cancel for a full refund, no deductions.
        </p>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Button className="flex-1 justify-center" loading={accepting} disabled={declining} onClick={() => respond("ACCEPT")}>
            <CheckCircle2 className="h-4 w-4" /> I&apos;ll still attend
          </Button>
          <Button
            variant="secondary"
            className="flex-1 justify-center"
            disabled={accepting || !signedInMobile}
            onClick={() => setDeclineOpen(true)}
          >
            Cancel & Get Refund
          </Button>
        </div>
        {!signedInMobile && (
          <p className="mt-2 text-center text-[11px] text-on-surface-variant">
            Sign in from My Bookings to cancel and request a refund.
          </p>
        )}
      </div>

      <Modal open={declineOpen} onClose={() => (declining ? null : setDeclineOpen(false))} title="Cancel & Get Refund?">
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant">
            Your ticket(s) will be voided immediately and can no longer be used at the door.
          </p>

          <div className="flex items-center justify-between rounded-xl border border-glass-stroke bg-surface-container px-4 py-3.5 text-sm">
            <span className="font-semibold text-on-surface">Refund Amount</span>
            <span className="font-semibold text-on-surface">₹{rupees}</span>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-on-surface">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
            <span>Full refund, no deductions — this is the event changing, not a change of mind. It'll reach your original payment method after cancellation.</span>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1 justify-center" onClick={() => setDeclineOpen(false)} disabled={declining}>
              Keep Ticket
            </Button>
            <Button variant="danger" className="flex-1 justify-center" loading={declining} onClick={() => respond("DECLINE")}>
              <CheckCircle2 className="h-4 w-4" /> Cancel & Request Refund
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function CancelBookingSection({
  orderId,
  isFree,
  refundPreview,
  onCancelled,
}: {
  orderId: string;
  isFree: boolean;
  refundPreview: { totalPaise: number; feePaise: number; refundPaise: number } | null;
  onCancelled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmCancel() {
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/orders/${orderId}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not cancel this booking.");
        return;
      }
      setOpen(false);
      onCancelled();
    } catch {
      setError("Could not cancel this booking — please try again.");
    } finally {
      setCancelling(false);
    }
  }

  const amount = (paise: number) => (paise / 100).toFixed(2);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 block w-full rounded-full border border-danger/30 py-2.5 text-center text-sm font-medium text-danger transition-colors hover:bg-danger/5"
      >
        Cancel Ticket
      </button>

      <Modal open={open} onClose={() => (cancelling ? null : setOpen(false))} title="Cancel Ticket?">
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant">Your ticket(s) will be voided immediately and can no longer be used at the door.</p>

          {isFree ? (
            <p className="rounded-xl bg-surface-container px-3.5 py-3 text-xs text-on-surface">
              This booking was free, so there&apos;s no refund to process.
            </p>
          ) : refundPreview ? (
            <div className="space-y-1.5 rounded-xl border border-glass-stroke bg-surface-container px-4 py-3.5 text-sm">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span>Ticket Amount</span>
                <span className="font-medium text-on-surface">₹{amount(refundPreview.totalPaise)}</span>
              </div>
              <div className="flex items-center justify-between text-on-surface-variant">
                <span>Transaction Charges Deducted</span>
                <span className="font-medium text-on-surface">₹{amount(refundPreview.feePaise)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between border-t border-glass-stroke pt-1.5 text-on-surface">
                <span className="font-semibold">Refund Amount</span>
                <span className="font-semibold">₹{amount(refundPreview.refundPaise)}</span>
              </div>
            </div>
          ) : null}

          {!isFree && (
            <div className="flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-on-surface">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
              <span>Your refund will be processed to the original payment method after cancellation.</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1 justify-center" onClick={() => setOpen(false)} disabled={cancelling}>
              Keep Ticket
            </Button>
            <Button variant="danger" className="flex-1 justify-center" loading={cancelling} onClick={confirmCancel}>
              <CheckCircle2 className="h-4 w-4" /> Cancel & Request Refund
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export default function OrderTicketPage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh flex-col bg-background">
          <StorefrontHeader />
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-on-surface-variant/40" />
          </div>
        </div>
      }
    >
      <OrderTicketContent id={params.id} />
    </Suspense>
  );
}
