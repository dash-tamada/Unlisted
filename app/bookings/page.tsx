"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Ticket, LogIn, Navigation, ChevronRight } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { LoginModal } from "@/components/public/LoginModal";
import { Footer } from "@/components/public/Footer";
import { Button } from "@/components/ui/Button";

// A purchased native ticket order (ticket types/phases with real pricing).
type TicketOrder = {
  id: string;
  ticketTypeName: string;
  ticketCount: number;
  totalPaise: number;
  paidAt: string | null;
  campaign: {
    name: string;
    code: string;
    imageUrl: string | null;
    venue: string | null;
    startDate: string | null;
    endDate: string | null;
  };
};

// A free event registration (RSVP) — the booking for a REGISTRATION-type
// event, which has no paid Order. Shown alongside ticket orders; deduped
// against orders by campaign so a TICKETED event's registration+order pair
// (the registration is just the identity step before buying) never shows as
// two bookings. A registration's own pass/ticket lives on its success page.
type Registration = {
  id: string;
  status: string;
  uniqueCode: string | null;
  createdAt: string;
  campaign: {
    name: string;
    code: string;
    imageUrl: string | null;
    venue: string | null;
    startDate: string | null;
    endDate: string | null;
  };
};

// No category filter along the top. The reference this layout follows has
// Dining / Events / Movies / Play because it sells all four; this platform
// sells events and nothing else, so a tab strip here would be one live tab
// beside three that can never contain anything. If other verticals ever
// arrive, the strip comes back with them.

export default function BookingsPage() {
  const [query, setQuery] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [orders, setOrders] = useState<TicketOrder[] | null>(null);
  const [registrations, setRegistrations] = useState<Registration[] | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  function load() {
    fetch("/api/public/auth/bookings")
      .then(async (res) => {
        const data = await res.json();
        setSignedIn(!!data.signedIn);
        setOrders(data.orders || []);
        setRegistrations(data.bookings || []);
      })
      .catch(() => {
        setSignedIn(false);
        setOrders([]);
        setRegistrations([]);
      });
  }

  // A ticketed event's registration + order are the same booking, so hide a
  // registration when there's already an order for that campaign. Also drop
  // rejected registrations — they aren't a valid booking to show.
  const orderCampaignCodes = new Set((orders ?? []).map((o) => o.campaign.code));
  const shownRegistrations = (registrations ?? []).filter(
    (r) => r.status !== "REJECTED" && !orderCampaignCodes.has(r.campaign.code)
  );
  const totalCount = (orders?.length ?? 0) + shownRegistrations.length;

  useEffect(() => {
    load();
  }, []);

  return (
    // Theme tokens, not the ink/mist palette this page used to hardcode —
    // that palette belongs to /admin and never responds to the storefront's
    // light/dark switch, so on a phone this page stayed cream while every
    // other public page went dark.
    <div className="relative min-h-dvh bg-background">
      <StorefrontHeader query={query} onQueryChange={setQuery} />

      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6">
        <h1 className="text-center font-ui text-headline-sm font-bold text-on-surface">Review your bookings</h1>

        <div className="mt-8">
          {signedIn === null ? (
            <p className="py-16 text-center font-ui text-body-sm text-on-surface-variant">Loading…</p>
          ) : !signedIn ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-glass-stroke bg-surface-container-lowest py-16 text-center">
              <LogIn className="h-6 w-6 text-on-surface-variant" />
              <p className="font-ui text-body-sm text-on-surface-variant">
                Sign in with your mobile number to see your bookings.
              </p>
              <Button size="sm" onClick={() => setLoginOpen(true)}>
                Sign In
              </Button>
            </div>
          ) : totalCount === 0 ? (
            <div className="rounded-2xl border border-dashed border-glass-stroke bg-surface-container-lowest py-16 text-center">
              <p className="font-ui text-body-sm text-on-surface-variant">
                No bookings yet — book a ticket or register for an event to see it here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {orders!.map((o) => (
                <BookingCard key={o.id} order={o} />
              ))}
              {shownRegistrations.map((r) => (
                <RegistrationCard key={r.id} registration={r} />
              ))}
            </div>
          )}
        </div>
      </div>

      <Footer />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSignedIn={() => {
          setLoginOpen(false);
          load();
        }}
      />
    </div>
  );
}

function BookingCard({ order }: { order: TicketOrder }) {
  const { campaign } = order;
  const when = campaign.startDate ? new Date(campaign.startDate) : null;

  // The whole card used to be one <Link>. It can't be any more: the
  // directions control below is itself a link, and an anchor inside an
  // anchor is invalid HTML that browsers silently un-nest, which breaks
  // whichever one loses. "View details" is the card's affordance now.
  return (
    <article className="rounded-2xl border border-glass-stroke bg-surface-container-lowest p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-ui text-body-lg font-bold text-on-surface">{campaign.name}</h2>
          {when && (
            <p className="mt-1.5 font-ui text-body-sm text-on-surface-variant">
              {format(when, "d MMM yyyy")} | {format(when, "h:mm a")}
            </p>
          )}
          <p className="mt-1 font-ui text-body-sm text-on-surface-variant">
            {order.ticketCount} {order.ticketCount === 1 ? "ticket" : "tickets"}
            {order.ticketTypeName ? ` · ${order.ticketTypeName}` : ""}
          </p>
        </div>

        {campaign.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={campaign.imageUrl}
            alt=""
            className="h-[120px] w-[92px] shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div className="flex h-[120px] w-[92px] shrink-0 items-center justify-center rounded-xl bg-surface-container-high">
            <Ticket className="h-6 w-6 text-on-surface-variant" />
          </div>
        )}
      </div>

      {campaign.venue && (
        <div className="mt-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-ui text-body-sm text-on-surface-variant">Location</p>
            <p className="mt-0.5 font-ui text-body-md text-on-surface">{campaign.venue}</p>
          </div>
          {/* Opens the venue in whatever maps app the device prefers. The
              icon alone is ambiguous, hence the label for screen readers —
              "link" with no name is the single most common thing that makes
              a booking page unusable without sight. */}
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campaign.venue)}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Directions to ${campaign.venue}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-glass-stroke text-on-surface transition-colors hover:bg-surface-container"
          >
            <Navigation className="h-4 w-4" />
          </a>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-glass-stroke pt-4">
        <span className="rounded-lg bg-success/15 px-3 py-1.5 font-ui text-label-md font-semibold text-success">
          {order.paidAt ? "Booked" : "Pending"}
        </span>
        <Link
          href={`/orders/${order.id}`}
          className="flex items-center gap-1 font-ui text-label-lg font-semibold text-on-surface transition-opacity hover:opacity-70"
        >
          View details <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}

const REGISTRATION_STATUS_LABEL: Record<string, string> = {
  APPROVED: "Registered",
  CHECKED_IN: "Checked In",
  PENDING: "Pending",
};

/** A free event registration (RSVP) shown in My Bookings. Mirrors the ticket
 *  BookingCard, but "View details" opens the registration's own pass/ticket
 *  page (the success page), not an order. */
function RegistrationCard({ registration }: { registration: Registration }) {
  const { campaign } = registration;
  const when = campaign.startDate ? new Date(campaign.startDate) : null;
  const statusLabel = REGISTRATION_STATUS_LABEL[registration.status] ?? "Registered";

  return (
    <article className="rounded-2xl border border-glass-stroke bg-surface-container-lowest p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-ui text-body-lg font-bold text-on-surface">{campaign.name}</h2>
          {when && (
            <p className="mt-1.5 font-ui text-body-sm text-on-surface-variant">
              {format(when, "d MMM yyyy")} | {format(when, "h:mm a")}
            </p>
          )}
          <p className="mt-1 font-ui text-body-sm text-on-surface-variant">Registration</p>
        </div>

        {campaign.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={campaign.imageUrl} alt="" className="h-[120px] w-[92px] shrink-0 rounded-xl object-cover" />
        ) : (
          <div className="flex h-[120px] w-[92px] shrink-0 items-center justify-center rounded-xl bg-surface-container-high">
            <Ticket className="h-6 w-6 text-on-surface-variant" />
          </div>
        )}
      </div>

      {campaign.venue && (
        <div className="mt-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-ui text-body-sm text-on-surface-variant">Location</p>
            <p className="mt-0.5 font-ui text-body-md text-on-surface">{campaign.venue}</p>
          </div>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campaign.venue)}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Directions to ${campaign.venue}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-glass-stroke text-on-surface transition-colors hover:bg-surface-container"
          >
            <Navigation className="h-4 w-4" />
          </a>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-glass-stroke pt-4">
        <span className="rounded-lg bg-success/15 px-3 py-1.5 font-ui text-label-md font-semibold text-success">
          {statusLabel}
        </span>
        <Link
          href={`/campaign/${campaign.code}/event/success?id=${registration.id}`}
          className="flex items-center gap-1 font-ui text-label-lg font-semibold text-on-surface transition-opacity hover:opacity-70"
        >
          View pass <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}
