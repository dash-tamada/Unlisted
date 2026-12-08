"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { format } from "date-fns";
import {
  Download,
  Loader2,
  Clock,
  XCircle,
  Calendar,
  MapPin,
  Tag,
  ShieldCheck,
  ScanLine,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ShareButton } from "@/components/public/ShareButton";
import { EventPass } from "@/components/public/EventPass";
import type { PassConfig } from "@/lib/event-pass";

const POLL_INTERVAL_MS = 4000;
const PAGE_BG = "#F6F0E9";

type RegistrationStatus = "PENDING" | "APPROVED" | "REJECTED" | "CHECKED_IN";

type CampaignInfo = {
  name: string;
  code: string;
  organizerName: string | null;
  imageUrl: string | null;
  venue: string | null;
  startDate: string | null;
  endDate: string | null;
  isPaid: boolean;
  priceAmount: number | null;
  pass?: PassConfig;
};

type PollResult = {
  status: RegistrationStatus;
  fullName: string;
  uniqueCode: string | null;
  checkedInAt: string | null;
  campaign: CampaignInfo;
};

function EventSuccessContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const nameParam = searchParams.get("name");

  const [result, setResult] = useState<PollResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/public/event-registrations/${id}`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error || "Could not load your registration.");
          return;
        }
        setResult(data);
      } catch {
        if (!cancelled) setError("Could not load your registration.");
      }
    }

    poll();
    // Only keeps polling while the decision is still pending — once
    // approved/rejected/checked-in, that's final, no need to keep hitting
    // the API.
    const interval = setInterval(() => {
      setResult((current) => {
        if (current && current.status !== "PENDING") {
          clearInterval(interval);
          return current;
        }
        poll();
        return current;
      });
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [id]);

  if (!id) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9] px-4 text-center">
        <p className="text-sm text-ink-500">Missing registration details.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9] px-4 text-center">
        <p className="text-sm text-ink-500">{error}</p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9]">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/40" />
      </div>
    );
  }

  const name = result.fullName || nameParam || "";
  const qrUrl = `/api/public/event-registrations/${id}/qrcode`;

  if (result.status === "PENDING") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-center shadow-soft sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold-400/15">
              <Clock className="h-7 w-7 text-gold-500" />
            </div>
            <h1 className="mt-4 font-display text-xl font-semibold text-ink-900">You're on the waitlist</h1>
            <p className="mt-1.5 text-sm text-ink-500">
              {name ? `Thanks, ${name}. ` : ""}
              Your registration is being reviewed. This page will update automatically once it's approved.
            </p>
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-ink-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for approval…
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (result.status === "REJECTED") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-center shadow-soft sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-danger/15">
              <XCircle className="h-7 w-7 text-danger" />
            </div>
            <h1 className="mt-4 font-display text-xl font-semibold text-ink-900">Registration not approved</h1>
            <p className="mt-1.5 text-sm text-ink-500">
              {name ? `Hi ${name}, ` : ""}
              unfortunately your registration wasn't approved for this event.
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // APPROVED or CHECKED_IN — the actual ticket.
  const { campaign } = result;
  const priceLabel = campaign.isPaid ? `₹${campaign.priceAmount ?? "—"} Entry` : "Free Entry";
  const dateLabel = campaign.startDate ? format(new Date(campaign.startDate), "EEE, d MMM yyyy | h:mm a") : null;
  const bookingId = `${campaign.code}-${result.uniqueCode}`;
  const checkedIn = result.status === "CHECKED_IN";

  // Premium Pass — when the organiser has enabled it, this replaces the plain
  // ticket-stub card with the designed, downloadable visitor pass. Backward
  // compatible: campaigns without it fall through to the original card below.
  if (campaign.pass?.enabled) {
    return (
      <div className="min-h-dvh bg-[#F6F0E9] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="mx-auto mb-5 flex w-full max-w-md items-center justify-between">
            <div className="w-10" />
            <h1 className="font-display text-lg font-semibold text-ink-900">Your Pass</h1>
            <ShareButton title={`My pass — ${campaign.name}`} light />
          </div>
          <EventPass
            config={campaign.pass}
            checkedIn={checkedIn}
            ribbonLabel="Visitor Pass"
            event={{
              name: campaign.name,
              organizerName: campaign.organizerName,
              imageUrl: campaign.imageUrl,
              venue: campaign.venue,
              startDate: campaign.startDate,
              endDate: campaign.endDate,
              priceLabel,
            }}
            holder={{
              name,
              code: result.uniqueCode || "",
              bookingId,
              qrUrl,
              ticketTypeLabel: priceLabel,
            }}
          />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F6F0E9] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto w-full max-w-xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="w-10" />
          <h1 className="font-display text-lg font-semibold text-ink-900">Your Ticket</h1>
          <ShareButton title={`My ticket — ${campaign.name}`} light />
        </div>

        <div className="relative overflow-visible rounded-3xl bg-white shadow-[0_20px_50px_rgba(15,20,32,0.14)]">
          {checkedIn && (
            <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-success px-4 py-1 text-xs font-semibold text-white shadow-soft">
              Checked In
            </div>
          )}

          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:p-6">
            <div className="h-40 w-full shrink-0 overflow-hidden rounded-2xl bg-mist-100 sm:h-32 sm:w-32">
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
              <h2 className="font-display text-lg font-semibold leading-snug text-ink-900">{campaign.name}</h2>
              {campaign.organizerName && (
                <p className="mt-0.5 text-sm text-ink-500">
                  Presented by <span className="font-medium text-[#521B2D]">{campaign.organizerName}</span>
                </p>
              )}

              <div className="mt-3 space-y-2">
                {dateLabel && (
                  <div className="flex items-center gap-2 text-sm text-ink-700">
                    <Calendar className="h-4 w-4 shrink-0 text-ink-400" /> {dateLabel}
                  </div>
                )}
                {campaign.venue && (
                  <div className="flex items-center gap-2 text-sm text-ink-700">
                    <MapPin className="h-4 w-4 shrink-0 text-ink-400" /> {campaign.venue}
                  </div>
                )}
                <div className="flex items-center gap-2 text-sm text-ink-700">
                  <Tag className="h-4 w-4 shrink-0 text-ink-400" /> {priceLabel}
                </div>
              </div>
            </div>
          </div>

          <Link
            href={`/campaign/${campaign.code}/event`}
            className="mx-5 block rounded-full bg-mist-100 py-2.5 text-center text-sm font-medium text-ink-600 transition-colors hover:bg-mist-200 sm:mx-6"
          >
            Tap for event details & more actions
          </Link>

          {/* Perforated tear line */}
          <div className="relative my-5 flex items-center">
            <div className="absolute -left-3 h-6 w-6 rounded-full sm:-left-[18px]" style={{ background: PAGE_BG }} />
            <div className="w-full border-t-2 border-dashed border-mist-200" />
            <div className="absolute -right-3 h-6 w-6 rounded-full sm:-right-[18px]" style={{ background: PAGE_BG }} />
          </div>

          <div className="flex flex-col items-center gap-5 px-5 pb-5 sm:flex-row sm:items-start sm:px-6 sm:pb-6">
            <div className="shrink-0 rounded-2xl border border-mist-200 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="Your check-in QR code" className="h-36 w-36" />
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs text-ink-500">1 Ticket</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.15em] text-ink-900">{result.uniqueCode}</p>
              <p className="text-sm text-ink-500">General Admission</p>
              <p className="mt-2 text-xs font-semibold text-ink-700">BOOKING ID: {bookingId}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-mist-100 bg-[#7A2E45]/10 px-5 py-3 sm:px-6">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#521B2D]" />
            <p className="text-xs text-ink-700">
              {checkedIn
                ? "You've already been checked in at the door."
                : "Present this QR code — or the code above — at the door. This ticket can only be used once."}
            </p>
          </div>

          <div className="flex items-center justify-between border-t border-mist-200 px-5 py-4 sm:px-6">
            <p className="text-sm font-semibold text-ink-900">Total Amount</p>
            <p className="text-lg font-bold text-ink-900">
              ₹{campaign.isPaid ? (campaign.priceAmount ?? 0).toFixed(2) : "0.00"}
            </p>
          </div>
        </div>

        {!checkedIn && (
          <a href={`${qrUrl}?download=1`} download className="mt-5 block">
            <Button variant="secondary" className="w-full justify-center">
              <Download className="h-4 w-4" /> Download Ticket QR
            </Button>
          </a>
        )}

        {checkedIn && (
          <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-ink-500">
            <ScanLine className="h-3.5 w-3.5" /> Checked in {result.checkedInAt ? format(new Date(result.checkedInAt), "d MMM, h:mm a") : ""}
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default function EventRegistrationSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F6F0E9]">
          <Loader2 className="h-6 w-6 animate-spin text-ink-500/40" />
        </div>
      }
    >
      <EventSuccessContent />
    </Suspense>
  );
}
