"use client";

/**
 * Premium Pass — the "designed visitor pass" rendering of a booked ticket,
 * used by BOTH the registration success page and a paid order's ticket page
 * when the campaign has passEnabled on (see lib/event-pass.ts). It re-skins
 * the same QR/code the door already trusts; it carries no entitlement of its
 * own, so it's safe to render purely from public data.
 *
 * The pass is one tall card with two zones: a themed hero (attendee name,
 * welcome headline, date/venue, category chips, QR + code, access list) and
 * a white sponsor footer grouped by tier — mirroring a physical event pass.
 *
 * "Download Pass" snapshots this exact card to a PNG with html-to-image, so
 * the downloaded image is pixel-for-pixel what's on screen (WYSIWYG). All
 * remote images (event artwork, sponsor logos) are Vercel Blob URLs served
 * with permissive CORS and are marked crossOrigin so the capture canvas
 * doesn't taint; the QR is same-origin.
 */

import { useRef, useState } from "react";
import { format } from "date-fns";
import { Download, Loader2, MapPin, CalendarDays, Check } from "lucide-react";
import { PassConfig, PASS_DEFAULT_THEME, PASS_DEFAULT_FOOTER_NOTE, PassSponsor } from "@/lib/event-pass";

export type PassEvent = {
  name: string;
  organizerName?: string | null;
  imageUrl?: string | null;
  venue?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  priceLabel?: string | null;
};

export type PassHolder = {
  name: string;
  code: string;
  bookingId: string;
  qrUrl: string;
  ticketTypeLabel?: string | null;
};

type Props = {
  config: PassConfig;
  event: PassEvent;
  holder: PassHolder;
  ribbonLabel?: string;
  checkedIn?: boolean;
};

/** Groups sponsors into their tier buckets, preserving first-seen tier order
 *  so the admin's ordering carries through to the footer. Untiered sponsors
 *  fall into a single unlabeled group rendered last. */
function groupSponsorsByTier(sponsors: PassSponsor[]): { tier: string; items: PassSponsor[] }[] {
  const order: string[] = [];
  const map = new Map<string, PassSponsor[]>();
  for (const s of sponsors) {
    const key = s.tier || "";
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(s);
  }
  // Unlabeled group always sorts to the end.
  order.sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));
  return order.map((tier) => ({ tier, items: map.get(tier)! }));
}

function formatDateRange(startISO?: string | null, endISO?: string | null): string | null {
  if (!startISO) return null;
  const start = new Date(startISO);
  if (Number.isNaN(start.getTime())) return null;
  if (endISO) {
    const end = new Date(endISO);
    if (!Number.isNaN(end.getTime()) && end.toDateString() !== start.toDateString()) {
      // Multi-day: "18 — 20 September 2026" when same month, else full both ends.
      if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
        return `${format(start, "d")} — ${format(end, "d MMMM yyyy")}`;
      }
      return `${format(start, "d MMM")} — ${format(end, "d MMM yyyy")}`;
    }
  }
  return format(start, "EEE, d MMMM yyyy · h:mm a");
}

export function EventPass({ config, event, holder, ribbonLabel = "Visitor Pass", checkedIn }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  const theme = config.theme || PASS_DEFAULT_THEME;
  const logoUrl = config.logoUrl;
  const dateRange = formatDateRange(event.startDate, event.endDate);
  const validity = config.validityLabel || (dateRange ? `Valid for ${dateRange}` : null);
  const footerNote = config.footerNote || PASS_DEFAULT_FOOTER_NOTE;
  const sponsorGroups = groupSponsorsByTier(config.sponsors);
  const filenameBase = `${event.name} - ${holder.name}`.replace(/[^\w\d]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "event-pass";

  async function handleDownload() {
    const node = cardRef.current;
    if (!node) return;
    setDownloading(true);
    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(node, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: theme,
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${filenameBase}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // A capture failure (e.g. a rare cross-origin taint) shouldn't leave a
      // stuck spinner — the on-screen pass is still fully usable.
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <div
        ref={cardRef}
        className="overflow-hidden rounded-[28px] shadow-[0_24px_60px_rgba(15,20,32,0.28)]"
        style={{
          backgroundColor: theme,
          // Layered sheen for depth on any base colour, plus a soft corner glow.
          backgroundImage:
            "linear-gradient(150deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.02) 34%, rgba(0,0,0,0.30) 100%), radial-gradient(120% 80% at 82% 8%, rgba(255,255,255,0.12), transparent 60%)",
        }}
      >
        {/* ── Top accent bar + banner ───────────────────────────────── */}
        <div className="flex items-stretch">
          <div className="flex flex-1 items-stretch">
            <div className="w-1/3" style={{ backgroundColor: "#1E5B3A", height: "10px" }} />
            <div className="w-1/4" style={{ backgroundColor: "#7FA8C9", height: "10px" }} />
            <div className="flex-1" style={{ height: "10px" }} />
          </div>
          <div
            className="flex items-center px-5 py-2 text-[15px] font-bold uppercase tracking-[0.12em] text-white"
            style={{ backgroundColor: "#521B2D" }}
          >
            {ribbonLabel}
          </div>
        </div>

        {/* ── Hero zone ─────────────────────────────────────────────── */}
        <div className="px-6 pt-5 text-white">
          {validity && (
            <p className="text-[11px] font-semibold uppercase leading-snug tracking-[0.14em] text-white/80">{validity}</p>
          )}
          <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-white/55">Admits One · Non-transferable</p>

          {checkedIn && (
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-300/30">
              <Check className="h-3.5 w-3.5" /> Checked in
            </div>
          )}

          <h1 className="mt-5 break-words font-display text-[34px] font-bold uppercase leading-[1.02] tracking-tight text-white">
            {holder.name}
          </h1>

          <div className="mt-6">
            <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-white/60">Welcome to</p>
            <p className="mt-1 font-display text-[22px] font-bold uppercase leading-tight text-white">{event.name}</p>
            {config.tagline && <p className="mt-2 max-w-[80%] text-[13px] leading-relaxed text-white/70">{config.tagline}</p>}
          </div>

          <div className="mt-5 space-y-1.5">
            {dateRange && (
              <div className="flex items-center gap-2 text-[13px] text-white/85">
                <CalendarDays className="h-4 w-4 shrink-0 text-white/50" /> {dateRange}
              </div>
            )}
            {event.venue && (
              <div className="flex items-center gap-2 text-[13px] text-white/85">
                <MapPin className="h-4 w-4 shrink-0 text-white/50" /> {event.venue}
              </div>
            )}
            {event.organizerName && (
              <p className="pt-0.5 text-[12px] text-white/55">
                Presented by <span className="font-semibold text-white/80">{event.organizerName}</span>
              </p>
            )}
          </div>

          {config.categoryTags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5">
              {config.categoryTags.map((tag, i) => (
                <span key={i} className="text-[12px] font-bold uppercase tracking-wide" style={{ color: "#D6BE96" }}>
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* ── Logo + QR + code ──────────────────────────────────────── */}
        {logoUrl ? (
          <>
            <div className="mt-6 flex items-end justify-between gap-4 px-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl} alt={event.name} crossOrigin="anonymous" className="h-16 w-auto max-w-[45%] object-contain object-left" />
              <div className="shrink-0 rounded-2xl bg-white p-2.5 shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={holder.qrUrl} alt="Your entry QR code" crossOrigin="anonymous" className="h-[132px] w-[132px]" />
              </div>
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-3 px-6 text-white">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.16em] text-white/55">{holder.ticketTypeLabel || "General Admission"}</p>
                <p className="mt-1 font-mono text-[24px] font-bold leading-none tracking-[0.12em] text-white">{holder.code}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-white/45">Booking ID</p>
                <p className="font-mono text-[12px] font-semibold text-white/85">{holder.bookingId}</p>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-6 flex items-center gap-5 px-6">
            <div className="shrink-0 rounded-2xl bg-white p-2.5 shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={holder.qrUrl} alt="Your entry QR code" crossOrigin="anonymous" className="h-[132px] w-[132px]" />
            </div>
            <div className="min-w-0 flex-1 text-white">
              <p className="text-[11px] uppercase tracking-[0.16em] text-white/55">{holder.ticketTypeLabel || "General Admission"}</p>
              <p className="mt-1 font-mono text-[26px] font-bold leading-none tracking-[0.12em] text-white">{holder.code}</p>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-white/45">Booking ID</p>
              <p className="font-mono text-[13px] font-semibold text-white/85">{holder.bookingId}</p>
            </div>
          </div>
        )}

        {/* ── Access list ───────────────────────────────────────────── */}
        {config.accessItems.length > 0 && (
          <div className="mt-6 px-6">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-white/60">This pass gives you access to</p>
            <ul className="mt-2 space-y-1">
              {config.accessItems.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] text-white/85">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "#D6BE96" }} /> {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* ── Footer note ───────────────────────────────────────────── */}
        <p className="mt-6 px-6 text-[11px] leading-relaxed text-white/55">{footerNote}</p>

        {/* ── Sponsor band ──────────────────────────────────────────── */}
        {sponsorGroups.length > 0 ? (
          <div className="mt-6 bg-white px-6 py-5">
            <div className="space-y-4">
              {sponsorGroups.map((group, gi) => (
                <div key={gi}>
                  {group.tier && (
                    <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-[0.18em] text-ink-500">{group.tier}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
                    {group.items.map((s, si) =>
                      s.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={si}
                          src={s.logoUrl}
                          alt={s.name || "Sponsor"}
                          crossOrigin="anonymous"
                          className="h-9 w-auto max-w-[120px] object-contain"
                        />
                      ) : (
                        <span key={si} className="text-[13px] font-semibold text-ink-700">
                          {s.name}
                        </span>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="h-6" />
        )}
      </div>

      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-mist-200 bg-white py-3 text-sm font-semibold text-ink-800 shadow-soft transition-colors hover:bg-mist-50 disabled:opacity-60"
      >
        {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {downloading ? "Preparing…" : "Download Pass"}
      </button>
    </div>
  );
}
