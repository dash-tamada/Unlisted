"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UnlisteddSymbol } from "@/components/brand/UnlisteddLogo";
import { motion } from "framer-motion";
import { formatEventDateIST } from "@/lib/ist-time";
import { type RegistrationFieldType } from "@/lib/registration-form";
import { getTrackingLinkId } from "@/lib/analytics-client";

// Maps a registration field type to the <input> attributes to render it with.
function inputAttrsFor(type?: RegistrationFieldType): { type: string; inputMode?: "numeric" | "email" | "tel" | "url" } {
  switch (type) {
    case "NUMBER":
      return { type: "text", inputMode: "numeric" };
    case "EMAIL":
      return { type: "email", inputMode: "email" };
    case "PHONE":
      return { type: "tel", inputMode: "tel" };
    case "DATE":
      return { type: "date" };
    case "LINK":
      return { type: "url", inputMode: "url" };
    default:
      return { type: "text" };
  }
}
import { UserRound, Phone, ArrowRight, Loader2, AlertCircle, Calendar, Lock, ShieldCheck, X, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { NativeTicketCheckout } from "./NativeTicketCheckout";

type CustomFieldDef = { id: string; label: string; type?: RegistrationFieldType; required: boolean };
type EventConfig = {
  id: string;
  code: string;
  name: string;
  eventBannerUrl: string | null;
  eventDetailBannerUrl: string | null;
  eventBookingBannerUrl: string | null;
  eventDescription: string | null;
  eventAgeFieldEnabled: boolean;
  eventCustomFields: CustomFieldDef[] | null;
  eventMaxAttendeesPerRegistration: number | null;
  otpVerificationRequired: boolean;
  isFull: boolean;
  startDate: string | null;
  endDate: string | null;
  venue: string | null;
  organizerName: string | null;
  category: string | null;
  genre: string | null;
  language: string | null;
  durationLabel: string | null;
  bestSuitedFor: string | null;
  tags: string[] | null;
  fillingFast: boolean;
  isPaid: boolean;
  priceAmount: number | null;
};

/** The registration form itself — a single details step (OTP verification
 *  was removed platform-wide, Aug 2026 — registration now submits directly).
 *  Rendered by two different routes: the real page (variant="page",
 *  full-viewport cream background, shows the event banner above the card)
 *  and the intercepted @modal route (variant="modal", floats inside
 *  EventModalOverlay's backdrop — no banner, just the form card as the
 *  popup content). Keeping this in one place means the two never drift
 *  apart. */
export function RegisterFormContent({ code, variant }: { code: string; variant: "page" | "modal" }) {
  const router = useRouter();
  const isModal = variant === "modal";

  const [config, setConfig] = useState<EventConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  // `step` is now only ever the identity sub-step. Reaching ticket
  // selection is tracked separately (`ticketsReached`) because the two are
  // no longer mutually exclusive: under the reordered flow the identity
  // step renders as an overlay ON TOP of a live, still-mounted ticket
  // selection, so "showing the OTP box" and "on the tickets screen" have to
  // be able to be true at the same time.
  const [step, setStep] = useState<"details" | "otp">("details");
  const [ticketsReached, setTicketsReached] = useState(false);
  const [otp, setOtp] = useState("");
  const [resendIn, setResendIn] = useState(0);
  // Resolved from the storefront session. A signed-in customer already proved
  // ownership of their number when they logged in, so re-verifying it here
  // would be asking them to do the same thing twice.
  const [customer, setCustomer] = useState<{ name: string | null; mobile: string; email: string | null } | null>(
    null
  );
  const [customerChecked, setCustomerChecked] = useState(false);
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const [ticketName, setTicketName] = useState("");
  // True once we know who the buyer is — either they were already signed in
  // when they arrived, or they've just completed the name/mobile (+ OTP)
  // step. Until then ticket selection is fully browsable but checkout is
  // gated, which is the whole point of the reordered flow: pick tickets
  // first, prove who you are only when there's actually something to pay for.
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  // Whether the identity step is currently showing as an overlay ON TOP of
  // the (still-mounted) ticket selection. Rendering it over the tickets step
  // rather than replacing it is what preserves the chosen tier, quantity,
  // seat and coupon across the interruption — swapping the step out would
  // unmount NativeTicketCheckout and throw all of that away.
  const [identityOpen, setIdentityOpen] = useState(false);
  // Whether this campaign has its own native ticket types configured
  // (admin Tickets tab). When it does, ticket selection renders inline
  // after registration; when it doesn't, the participant goes to the plain
  // success page.
  const [hasNativeTickets, setHasNativeTickets] = useState(false);
  // Whether the tickets lookup has come back yet — NOT whether it found
  // anything. `hasNativeTickets` starts false and only turns true on a
  // successful response, so "false" on its own can equally mean "this event
  // sells no tickets" or "we haven't asked yet". Rendering can't tell those
  // apart, and guessing wrong shows the registration form to someone who
  // should be looking at a ticket list.
  const [ticketsChecked, setTicketsChecked] = useState(false);
  // Reported up by NativeTicketCheckout once it knows. Decides the column
  // width below: a ticket list reads best at a narrow measure, a venue map
  // needs every pixel it can get.
  const [ticketsHaveLayout, setTicketsHaveLayout] = useState(false);
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [age, setAge] = useState("");
  const [corporateEmail, setCorporateEmail] = useState("");
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [attendeeCount, setAttendeeCount] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [closedNow, setClosedNow] = useState(false);
  const [slowLoad, setSlowLoad] = useState(false);

  const loadConfig = useCallback(() => {
    setConfigError(null);
    setSlowLoad(false);
    setTicketsChecked(false);
    const controller = new AbortController();
    // A 20s hard cap so a genuinely stuck request (dead dev server, network
    // hiccup, etc.) shows an error with a retry option instead of spinning
    // forever. A much shorter 5s marker separately surfaces a "still
    // loading" hint with its own retry button — 20s felt like a long,
    // unexplained silent wait.
    const hardTimeout = setTimeout(() => controller.abort(), 20000);
    const slowTimeout = setTimeout(() => setSlowLoad(true), 5000);

    // Whether this event sells its own tickets decides which screen the
    // visitor lands on, so it is asked for IN PARALLEL with the event
    // itself, not nested inside its .then(). Chained, the two requests ran
    // as a waterfall — and on a cold dev server, where each API route
    // compiles on first hit, that second leg can take seconds. For all of
    // those seconds `config` was set while `hasNativeTickets` was still
    // false, which rendered the registration form on a ticketed event: the
    // exact screen the reordered flow exists to stop showing.
    //
    // The external embed used to be checked here and took priority,
    // skipping registration entirely. That path is retired — the embed
    // field has been removed from the admin, and honouring a leftover value
    // would mean an event silently bypasses this platform's own tickets,
    // GST, coupons and seating map with no way to switch it off.
    fetch(`/api/public/campaigns/${code}/tickets`, { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => setHasNativeTickets(Array.isArray(d.ticketTypes) && d.ticketTypes.length > 0))
      .catch(() => setHasNativeTickets(false))
      .finally(() => setTicketsChecked(true));

    fetch(`/api/public/campaigns/${code}/event`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (!data.campaign) {
          setConfigError(data.error || "Event registration isn't available for this campaign.");
          return;
        }
        setConfig(data.campaign);
      })
      .catch((err) => {
        setConfigError(
          err?.name === "AbortError"
            ? "This is taking longer than expected — the server may be unavailable."
            : "Could not load this event."
        );
      })
      .finally(() => {
        clearTimeout(hardTimeout);
        clearTimeout(slowTimeout);
      });
  }, [code]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Storefront session. Checked once on mount; `customerChecked` gates the
  // render so the form never flashes up for a second before we discover the
  // visitor is already signed in and skip straight past it.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/public/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.signedIn && d.mobile)
          setCustomer({ name: d.name ?? null, mobile: String(d.mobile), email: d.email ?? null });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCustomerChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Resend cooldown for the SMS code — without it an impatient tap sends
  // several messages and burns through the SMS quota.
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  /**
   * A signed-in customer's name, mobile, and (once they've given it once)
   * corporate email are exactly what this form would ask them to type — so
   * all three are pre-filled the moment the session check resolves, on
   * EVERY event, not just ticketed ones. That cuts the form down to just
   * whatever's genuinely new (event-specific fields) instead of making
   * someone who's already logged in retype what the platform already knows
   * about them. Only ever fills an empty field (functional update reading
   * the current value first), so anything the visitor already typed before
   * the session check resolves is never clobbered.
   */
  useEffect(() => {
    // Runs on the tickets step too, not just "details" — under the reordered
    // flow a signed-in visitor never renders the details step at all, and
    // their name/email still have to reach `participant` below. Only the OTP
    // step is excluded, where rewriting the number mid-verification would
    // invalidate the code that was just sent.
    if (!customerChecked || !customer || step === "otp") return;
    setFullName((v) => v || customer.name || "");
    setMobile((v) => v || customer.mobile.replace(/\D/g, "").slice(-10));
    setCorporateEmail((v) => v || customer.email || "");
  }, [customerChecked, customer, step]);

  /**
   * On a ticketed event, EVERYONE lands on ticket selection first — signed
   * in or not. That's the reordered flow: see the tickets, choose a tier and
   * quantity, and only then get asked who you are (and only if we don't
   * already know). A signed-in customer additionally has their identity
   * settled here and is never asked again, so their next stop after picking
   * tickets is the payment gateway itself.
   *
   * Waits on `customerChecked` even for anonymous visitors — jumping before
   * the session resolves would mean a signed-in customer briefly counted as
   * anonymous and got asked to re-prove a number they logged in with.
   *
   * An event without native ticket types has no "tickets" step to jump to,
   * so it keeps the original details-first path (the prefill effect above is
   * what removes friction there instead).
   */
  useEffect(() => {
    if (!config || !customerChecked) return;
    if (ticketsReached || !hasNativeTickets) return;
    if (customer) {
      setTicketName(customer.name || "Guest");
      // Same "don't clobber what they typed" guard as the prefill effect
      // above — this just makes sure the skip-straight-to-tickets path also
      // carries the known corporate email through to `participant.email`
      // below, instead of leaving it blank because the form step (and its
      // own prefill effect) never actually rendered.
      setCorporateEmail((v) => v || customer.email || "");
      // Logging in already proved ownership of the number, so there is
      // nothing left to verify and no reason to stop them again at checkout.
      setIdentityConfirmed(true);
    }
    setTicketsReached(true);
  }, [config, customerChecked, customer, hasNativeTickets, ticketsReached]);

  function handleMobileChange(value: string) {
    setMobile(value.replace(/\D/g, "").slice(0, 10));
  }

  function validateDetails(): string | null {
    if (fullName.trim().length < 2) return "Please enter your full name.";
    if (!/^\d{10}$/.test(mobile)) return "Enter exactly 10 digits, numbers only.";
    if (config?.eventAgeFieldEnabled) {
      const ageNum = Number(age);
      if (!age || !Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) return "Enter a valid age.";
    }
    // Corporate email is no longer asked for by default (Aug 2026) — an
    // event that wants an email address collects it via its own
    // admin-configured custom field below instead, same as any other field.
    for (const field of config?.eventCustomFields || []) {
      if (field.required && !customValues[field.id]?.trim()) return `${field.label} is required.`;
    }
    if (config?.eventMaxAttendeesPerRegistration != null) {
      const n = Number(attendeeCount);
      if (!Number.isInteger(n) || n < 1) return "Enter a valid number of attendees.";
      if (n > config.eventMaxAttendeesPerRegistration) {
        return `You can register at most ${config.eventMaxAttendeesPerRegistration} people.`;
      }
    }
    return null;
  }

  async function submitRegistration() {
    const res = await fetch(`/api/public/campaigns/${code}/event/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.trim(),
        mobile,
        // No idToken: the number is proven either by an already-signed-in
        // customer session (numberAlreadyVerified) or by the WhatsApp OTP
        // verify below, which signs the customer in — the server accepts a
        // matching customer session as proof (see the register route).
        age: config?.eventAgeFieldEnabled ? Number(age) : undefined,
        corporateEmail: corporateEmail.trim(),
        customFields: customValues,
        attendeeCount: config?.eventMaxAttendeesPerRegistration != null ? Number(attendeeCount) : undefined,
        // Tracking-link attribution (gvlink) if the visitor arrived via a
        // /go/<slug> link — validated server-side against this campaign.
        trackingLinkId: getTrackingLinkId() ?? undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.full) {
        setClosedNow(true);
        return false;
      }
      setError(data.error || "Something went wrong. Please try again.");
      return false;
    }
    const displayName = data.fullName || fullName.trim();

    // Native ticket selection shows inline here instead of sending the
    // participant to the plain success page. Under the reordered flow the
    // visitor is normally ALREADY on that step with a selection made — this
    // just closes the identity overlay and unblocks the pay button, leaving
    // their chosen tier/quantity/seat/coupon untouched.
    if (hasNativeTickets) {
      setTicketName(displayName);
      setRegistrationId(data.registrationId);
      setIdentityConfirmed(true);
      setIdentityOpen(false);
      setStep("details");
      setOtp("");
      setError(null);
      setTicketsReached(true);
      return true;
    }

    router.push(`/campaign/${code}/event/success?id=${data.registrationId}&name=${encodeURIComponent(displayName)}`);
    return true;
  }

  async function handleDetailsSubmit(e: React.FormEvent) {
    e.preventDefault();

    setError(null);
    const validationError = validateDetails();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      // The event decides whether a number has to be proven. When it
      // doesn't — or it's already been proven via login, see
      // `numberAlreadyVerified` below — this is the direct path that has
      // always existed for the non-OTP case.
      if (!config?.otpVerificationRequired || numberAlreadyVerified) {
        await submitRegistration();
        return;
      }

      // Send the OTP over WhatsApp via Pinnacle — the same route the
      // storefront login uses (lib/whatsapp-otp.ts). The code is checked
      // server-side on verify below.
      const res = await fetch("/api/public/auth/whatsapp-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not send the verification code. Check the number and try again.");
        return;
      }
      setStep("otp");
      setResendIn(30);
    } catch {
      setError("Could not send the verification code. Check the number and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit code we sent you.");
      return;
    }

    setSubmitting(true);
    try {
      // Verify the WhatsApp code server-side. On success this signs the
      // customer in for this (now-verified) number — the register route then
      // accepts the matching customer session as proof, so submitRegistration
      // needs no token.
      const res = await fetch("/api/public/auth/whatsapp-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, code: otp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That code didn't match. Check it and try again.");
        return;
      }
      await submitRegistration();
    } catch {
      setError("That code didn't match. Check it and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendOtp() {
    if (resendIn > 0) return;
    setError(null);
    try {
      const res = await fetch("/api/public/auth/whatsapp-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not resend the code. Please try again in a moment.");
        return;
      }
      setResendIn(30);
    } catch {
      setError("Could not resend the code. Please try again in a moment.");
    }
  }

  // ---- configError state ----
  if (configError) {
    const body = (
      <div className="flex flex-col items-center justify-center gap-4 text-center">
        <p className="text-sm text-on-surface-variant">{configError}</p>
        <button
          onClick={loadConfig}
          className="rounded-xl border border-glass-stroke bg-surface-container px-4 py-2 text-sm font-medium text-on-surface hover:bg-white/[0.06]"
        >
          Try again
        </button>
      </div>
    );
    return isModal ? (
      <div className="mx-auto w-full max-w-md rounded-[28px] glass-panel p-10 shadow-2xl">{body}</div>
    ) : (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4 text-center">{body}</div>
    );
  }

  // ---- loading state ----
  // Held until ALL THREE of the things that decide which screen to show
  // have resolved: the event, the tickets lookup, and the storefront
  // session. Waiting only on `config` was the bug — the form is what
  // renders while the other two are still in flight, so a ticketed event
  // showed name/mobile/OTP first and only swapped to ticket selection once
  // the tickets response landed. A spinner for those few hundred
  // milliseconds is honest; the wrong screen is not.
  // The final clause closes a one-frame flash: the effect that moves a
  // ticketed event onto the tickets step runs AFTER commit, so the render
  // where all three resolve would still paint the form once before it fires.
  // It can't stall — that effect's own preconditions are exactly the three
  // conditions above, which are already true whenever this clause is
  // reached.
  if (!config || !ticketsChecked || !customerChecked || (hasNativeTickets && !ticketsReached)) {
    const spinner = (
      <div className="flex flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-on-surface-variant/60" />
        {slowLoad && (
          <>
            <p className="max-w-[220px] text-xs text-on-surface-variant">This is taking longer than usual…</p>
            <button
              onClick={loadConfig}
              className="rounded-lg border border-glass-stroke bg-surface-container px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-white/[0.06]"
            >
              Try again
            </button>
          </>
        )}
      </div>
    );
    return isModal ? (
      <div className="mx-auto flex w-full max-w-md items-center justify-center rounded-[28px] glass-panel p-16 shadow-2xl">
        {spinner}
      </div>
    ) : (
      <div className="flex min-h-dvh items-center justify-center bg-background">{spinner}</div>
    );
  }

  // ---- registration closed state ----
  if (config.isFull || closedNow) {
    const closedCard = (
      <div className="rounded-xl2 border border-glass-stroke bg-surface-container p-6 text-center shadow-soft sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-container-high">
          <Lock className="h-6 w-6 text-on-surface-variant" />
        </div>
        <h1 className="mt-4 font-display text-xl font-semibold text-on-surface">{config.name}</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Registration is closed.</p>
      </div>
    );

    if (isModal) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto w-full max-w-md"
        >
          {closedCard}
        </motion.div>
      );
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          {closedCard}
        </motion.div>
      </div>
    );
  }

  // A signed-in customer's number was already proven at login — matched
  // against the CURRENT mobile field value (not just "is someone signed
  // in") so this flips back off the moment they edit it to a number that
  // hasn't been verified. Drives both the actual skip-the-OTP-step logic in
  // handleDetailsSubmit and the submit button's label below, so the button
  // never promises to "send a code" when the tap it's about to handle isn't
  // going to send one.
  const numberAlreadyVerified = !!customer && customer.mobile === mobile;

  const isTicketsStep = ticketsReached;

  // "Fri, 4 Sep | 7 PM • Lamakaan" — the one line of context the booking
  // screen needs. Everything else about the event was on the page they came
  // from; repeating the poster, the blurb and the organiser here just pushes
  // the actual prices below the fold.
  const bookingMeta = [
    config.startDate ? formatEventDateIST(config.startDate, "EEE, d MMM") : null,
    config.startDate ? formatEventDateIST(config.startDate, "h:mm a") : null,
  ]
    .filter(Boolean)
    .join(" | ");

  // ---- ticket step ----
  // A real page, not a floating card. The booking screen used to be a
  // bounded, internally-scrolling panel inside the intercepting modal, with
  // a banner strip across the top — which meant two scroll containers, a
  // fixed 88vh height to fight with, and the tier prices starting halfway
  // down the viewport. This is the shape it should have been: a slim header
  // carrying the event's identity, and the ticket list on the page itself.
  const ticketsScreen = (
    // Page ground is a shade off-white so the white ticket cards read as
    // cards. On a pure-white page the only thing separating a card from its
    // background is a 1px hairline, which flattens the whole list.
    <div className="min-h-dvh bg-surface-container-low">
      <header className="sticky top-0 z-30 border-b border-glass-stroke bg-surface-container-lowest">
        {/* Two shapes, one bar. On a phone the pattern is a back arrow with
            the event name left-aligned beside it — the mark is wasted space
            at 360px, and a centred title squeezed between two controls
            truncates to nothing. From sm up it becomes the wider layout:
            mark at the window edge, title centred, close on the right. */}
        <div className="flex h-16 w-full items-center gap-3 px-4 sm:h-[72px] sm:gap-4 sm:px-6">
          <button
            type="button"
            onClick={() => router.push(`/campaign/${code}/event`)}
            aria-label="Back to event"
            className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface transition-colors active:bg-surface-container sm:hidden"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          <Link
            href="/events"
            className="hidden shrink-0 items-center text-primary sm:flex"
            aria-label="UNLISTEDD home"
          >
            <UnlisteddSymbol className="h-9 w-auto" />
          </Link>

          {/* `min-w-0` is what lets the title actually truncate — a flex child
              defaults to min-width:auto and would otherwise push the controls
              off the edge on a long event name. */}
          <div className="min-w-0 flex-1 text-left sm:text-center">
            <p className="truncate font-ui text-body-md font-semibold text-on-surface">{config.name}</p>
            {(bookingMeta || config.venue) && (
              <p className="truncate font-ui text-body-sm text-on-surface-variant">
                {bookingMeta}
                {bookingMeta && config.venue ? " \u2022 " : ""}
                {config.venue}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => router.push(`/campaign/${code}/event`)}
            aria-label="Back to event"
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface sm:flex"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* The width cap lives HERE rather than inside the checkout
          component. Same intent either way, but this element is the page
          shell — it renders on every path — so the measure can't end up
          depending on which internal branch the checkout happens to take. */}
      <main
        className={cn(
          "mx-auto w-full px-4 py-6 sm:px-6 sm:py-10",
          ticketsHaveLayout ? "max-w-6xl" : "max-w-3xl"
        )}
      >
        {hasNativeTickets ? (
          <NativeTicketCheckout
            code={code}
            campaignId={config.id}
            eventName={config.name}
            participant={{
              name: ticketName,
              mobile: `+91${mobile}`,
              email: corporateEmail.trim(),
              registrationId: registrationId || undefined,
            }}
            hasIdentity={identityConfirmed}
            onNeedIdentity={() => {
              setError(null);
              setStep("details");
              setIdentityOpen(true);
            }}
            onLayoutResolved={setTicketsHaveLayout}
          />
        ) : null}
      </main>
    </div>
  );

  // ---- details step: narrow padded form card ----
  const formCard = (
    <div className="rounded-xl2 border border-glass-stroke bg-surface-container p-6 shadow-soft sm:p-8">
      {/* Two jobs, one card. Standalone (an event with no native tickets) it
          is still the whole registration screen and leads with the event's
          own name. Opened over a ticket selection it is a checkout
          interruption instead, so it says what it wants and why rather than
          repeating an event title the visitor is already looking at. */}
      {identityOpen ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-on-surface">Who are these tickets for?</h1>
              <p className="mt-1.5 text-sm text-on-surface-variant">
                {step === "otp"
                  ? "Verify your number and we'll take you straight to payment."
                  : "We need a name and mobile number before payment. Your selection is saved."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIdentityOpen(false);
                setStep("details");
                setOtp("");
                setError(null);
              }}
              aria-label="Back to tickets"
              className="-mr-1 -mt-1 shrink-0 rounded-full p-2 text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </>
      ) : (
        <>
          <h1 className="font-display text-xl font-semibold text-on-surface">{config.name}</h1>
          {config.eventDescription && (
            <p className="mt-1.5 text-sm text-on-surface-variant">{config.eventDescription}</p>
          )}
          {(config.startDate || config.endDate) && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-on-surface-variant">
              <Calendar className="h-3.5 w-3.5" />
              {config.startDate ? formatEventDateIST(config.startDate, "dd MMM yyyy") : ""}
              {config.endDate ? ` – ${formatEventDateIST(config.endDate, "dd MMM yyyy")}` : ""}
            </p>
          )}
        </>
      )}

      <form onSubmit={handleDetailsSubmit} className={cn("mt-6 space-y-4", step === "otp" && "hidden")}>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">Full Name</label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant/60" />
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  autoComplete="name"
                  className="w-full rounded-xl border border-glass-stroke bg-surface-container-high py-3 pl-10 pr-4 text-base text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">Mobile Number</label>
              <div className="flex items-center gap-2">
                <span className="flex h-[48px] items-center rounded-xl border border-glass-stroke bg-surface-container-high px-3 text-base text-on-surface-variant sm:h-[46px] sm:text-sm">
                  +91
                </span>
                <div className="relative flex-1">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant/60" />
                  <input
                    value={mobile}
                    onChange={(e) => handleMobileChange(e.target.value)}
                    inputMode="numeric"
                    placeholder="9876543210"
                    autoComplete="tel-national"
                    className="w-full rounded-xl border border-glass-stroke bg-surface-container-high py-3 pl-10 pr-4 text-base tracking-wide text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm"
                  />
                </div>
              </div>
            </div>

            {config.eventAgeFieldEnabled && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">Age</label>
                <input
                  value={age}
                  onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  inputMode="numeric"
                  placeholder="e.g. 28"
                  className="w-full rounded-xl border border-glass-stroke bg-surface-container-high px-4 py-3 text-base text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm"
                />
              </div>
            )}

            {/* Corporate email is no longer asked for by default (Aug
                2026) — an event that wants an email address on file adds
                its own field below via the admin's Registration Fields
                config instead, same as any other custom question. */}

            {(config.eventCustomFields || []).map((field) => (
              <div key={field.id}>
                <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">
                  {field.label} {field.required && <span className="text-on-surface-variant/60">*</span>}
                </label>
                <input
                  {...inputAttrsFor(field.type)}
                  value={customValues[field.id] || ""}
                  onChange={(e) => setCustomValues((v) => ({ ...v, [field.id]: e.target.value }))}
                  placeholder={field.label}
                  className="w-full rounded-xl border border-glass-stroke bg-surface-container-high px-4 py-3 text-base text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm"
                />
              </div>
            ))}

            {config.eventMaxAttendeesPerRegistration != null && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">
                  Number of attendees <span className="text-on-surface-variant/60">*</span>
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={config.eventMaxAttendeesPerRegistration}
                  value={attendeeCount}
                  onChange={(e) => setAttendeeCount(e.target.value)}
                  className="w-full rounded-xl border border-glass-stroke bg-surface-container-high px-4 py-3 text-base text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm"
                />
                <p className="mt-1 text-[11px] text-on-surface-variant/70">
                  How many people are you registering? Up to {config.eventMaxAttendeesPerRegistration}.
                </p>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="group flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-primary-container py-3.5 text-base font-semibold text-white shadow-[0_14px_28px_-10px_rgba(255,87,11,0.5)] transition-all active:scale-[0.98] disabled:opacity-60 sm:text-sm sm:hover:bg-primary sm:hover:text-on-primary"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              )}
              {submitting
                ? config.otpVerificationRequired && !numberAlreadyVerified
                  ? "Sending code…"
                  : identityOpen
                    ? "Continuing…"
                    : "Registering…"
                : config.otpVerificationRequired && !numberAlreadyVerified
                  ? "Send verification code"
                  : identityOpen
                    ? "Continue to payment"
                    : "Register"}
            </button>
          </form>

          {/* OTP step. Replaces the details form in place rather than being a
              separate route, so going back doesn't lose what was typed. */}
          {step === "otp" && (
            <div className="mt-6 space-y-4">
              <div className="flex items-start gap-2 rounded-xl bg-surface-container-high px-3.5 py-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-on-surface-variant" />
                <p className="text-xs text-on-surface-variant">
                  We sent a 6-digit code on WhatsApp to <span className="font-medium text-on-surface">+91 {mobile}</span>.
                </p>
              </div>

              <form onSubmit={verifyOtp} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">Verification code</label>
                  <input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    className="w-full rounded-xl border border-glass-stroke bg-surface-container-high px-4 py-3 text-center text-lg font-semibold tracking-[0.4em] text-on-surface placeholder:tracking-[0.4em] placeholder:text-on-surface-variant/40 focus:border-primary focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-primary-container py-3.5 text-base font-semibold text-white shadow-[0_14px_28px_-10px_rgba(255,87,11,0.5)] transition-all active:scale-[0.98] disabled:opacity-60 sm:text-sm sm:hover:bg-primary sm:hover:text-on-primary"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting ? "Verifying…" : identityOpen ? "Verify and continue" : "Verify and register"}
                </button>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("details");
                      setOtp("");
                      setError(null);
                    }}
                    className="text-on-surface-variant hover:text-on-surface"
                  >
                    Change number
                  </button>
                  <button
                    type="button"
                    onClick={resendOtp}
                    disabled={resendIn > 0}
                    className="font-medium text-primary disabled:text-on-surface-variant/60"
                  >
                    {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                  </button>
                </div>
              </form>
            </div>
          )}
    </div>
  );

  // The identity step over a live ticket selection. The tickets screen
  // stays mounted underneath — this is a layer, not a replacement — so the
  // chosen tier, quantity, seat and applied coupon are all exactly where
  // they were when the visitor comes back.
  const identityLayer = identityOpen ? (
    <div className="fixed inset-0 z-[90] flex justify-center overflow-y-auto overscroll-contain bg-black/60 px-4 py-8 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-md"
      >
        {formCard}
      </motion.div>
    </div>
  ) : null;

  // The booking screen is its own full page, so it returns before the
  // centred-card shells below — those exist for the narrow registration
  // form, and wrapping a page-width layout in them is what produced the
  // floating panel with a banner strip across the top.
  if (isTicketsStep) {
    return (
      <>
        {ticketsScreen}
        {identityLayer}
      </>
    );
  }

  if (isModal) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto w-full max-w-md"
      >
        {formCard}
      </motion.div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md"
      >
        {formCard}
      </motion.div>
    </div>
  );
}
