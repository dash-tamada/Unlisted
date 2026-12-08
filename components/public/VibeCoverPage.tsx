"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { formatEventDateIST } from "@/lib/ist-time";
import { ChevronLeft, Share2, MapPin, Play, Moon } from "lucide-react";
import { VIBE_LABELS, VIBE_IMAGES, VIBE_ACCENTS, type VibeLabel } from "@/lib/vibes";

/** A category may have no photograph yet (VIBE_IMAGES entry is null). Every
 *  place this file painted one is given the category's accent wash instead,
 *  so the cover still reads as designed rather than as a missing image. */
function vibeBackdrop(label: VibeLabel): React.CSSProperties {
  const image = VIBE_IMAGES[label];
  if (image) return { backgroundImage: `url('${image}')` };
  const accent = VIBE_ACCENTS[label];
  return { background: `linear-gradient(160deg, rgb(${accent} / 0.55), rgb(${accent} / 0.12) 70%)` };
}
import { StorefrontHeader } from "./StorefrontHeader";
import { EventRow } from "./EventRow";
import { Footer } from "./Footer";
import type { StorefrontEvent } from "./EventCard";

/** Category landing page reached from a BrowseByVibe tile. Mobile/tablet
 *  (below `sm`) renders the asbl_go reference prototype's mobile "cover"
 *  page exactly (canvas color, stacked peek cards, avatar thumb + pin
 *  button, huge title, hero image with play/moon controls, vertical poster
 *  list) — untouched below. Desktop (`sm` and up) instead uses the same
 *  landscape page shell as the homepage/`/events` (StorefrontHeader, a wide
 *  banner, an event grid, Footer), since the portrait phone-app "cover"
 *  treatment doesn't translate to a wide viewport. */
export function VibeCoverPage({ label, events }: { label: VibeLabel; events: StorefrontEvent[] }) {
  return (
    <>
      <div className="sm:hidden">
        <MobileVibeCover label={label} events={events} />
      </div>
      <div className="hidden sm:block">
        <DesktopVibeCover label={label} events={events} />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Desktop / laptop / TV — landscape page matching home/events         */
/* ------------------------------------------------------------------ */

function DesktopVibeCover({ label, events }: { label: VibeLabel; events: StorefrontEvent[] }) {
  const heroImg = VIBE_IMAGES[label];

  return (
    <>
      <StorefrontHeader />

      <div className="mx-auto w-full max-w-5xl px-6 pt-9">
        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-[#521B2D]"
        >
          <ChevronLeft className="h-4 w-4" /> Back to UNLISTEDD
        </Link>

        <div className="relative aspect-[21/7] w-full overflow-hidden rounded-[28px] bg-mist-100 shadow-[0_20px_45px_-18px_rgba(150,55,10,0.32)]">
          {heroImg ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={heroImg} alt={label} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full" style={vibeBackdrop(label)} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
          <div className="absolute inset-x-8 bottom-7">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/80">Browse by vibe</p>
            <h1 className="mt-1 font-editorial text-4xl font-bold uppercase tracking-wide text-white">{label}</h1>
          </div>
        </div>
      </div>

      <EventRow
        title={events.length ? `${events.length} ${events.length === 1 ? "Event" : "Events"}` : "Events"}
        events={events}
        variant="upcoming"
        forceGrid
      />

      {events.length === 0 && (
        <div className="mx-auto max-w-5xl px-6 pb-16 text-center">
          <p className="text-sm text-ink-500">No events in {label} yet — check back soon.</p>
        </div>
      )}

      <Footer />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile / tablet — asbl_go reference "cover" page, unchanged          */
/* ------------------------------------------------------------------ */

function MobileVibeCover({ label, events }: { label: VibeLabel; events: StorefrontEvent[] }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [night, setNight] = useState(false);

  useEffect(() => {
    setMounted(false);
    setNight(false);
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setMounted(true)));
    return () => cancelAnimationFrame(raf);
  }, [label]);

  const others = useMemo(() => VIBE_LABELS.filter((l) => l !== label).slice(0, 2), [label]);
  const heroImg = VIBE_IMAGES[label];
  const thumbImg = events[0]?.imageUrl || heroImg;
  const month = useMemo(() => format(new Date(), "MMMM").toUpperCase(), []);

  async function share() {
    const link = typeof window !== "undefined" ? window.location.href : "";
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // clipboard permissions can fail silently — sharing isn't essential
    }
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md overflow-x-clip bg-[#ECE2D8] font-ui text-[#2A0C16]">
      {/* top bar */}
      <div className="flex items-center justify-between gap-3 px-[18px] pb-1 pt-4">
        <button
          onClick={() => router.back()}
          aria-label="Back"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-[#2A0C16] transition-transform active:scale-90"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h2 className="truncate text-[21px] font-extrabold tracking-[-0.3px]">{label}</h2>
          <span className="text-xs opacity-50">(Hyderabad)</span>
        </div>
        <button
          onClick={share}
          aria-label="Share"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-[#2A0C16] transition-transform active:scale-90"
        >
          <Share2 className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* stacked peek + cover */}
      <div className="relative mx-[18px] mt-[14px] pt-[22px]">
        {others[1] && (
          <Link
            href={`/vibe/${encodeURIComponent(others[1])}`}
            aria-label={others[1]}
            className="absolute left-1/2 top-0 h-10 w-[74%] -translate-x-1/2 overflow-hidden rounded-t-[24px] bg-cover bg-[center_35%] shadow-[0_-5px_12px_rgba(55,48,35,0.08)] brightness-[0.97]"
            style={vibeBackdrop(others[1])}
          >
            <span className="absolute inset-0 bg-[#ECE2D8]/60" />
          </Link>
        )}
        {others[0] && (
          <Link
            href={`/vibe/${encodeURIComponent(others[0])}`}
            aria-label={others[0]}
            className="absolute left-1/2 top-[11px] h-10 w-[86%] -translate-x-1/2 overflow-hidden rounded-t-[24px] bg-cover bg-[center_35%] shadow-[0_-5px_12px_rgba(55,48,35,0.08)]"
            style={vibeBackdrop(others[0])}
          >
            <span className="absolute inset-0 bg-[#ECE2D8]/60" />
          </Link>
        )}

        <div
          className="relative z-[2] transition-[transform,opacity] duration-[420ms] ease-out"
          style={{
            transform: mounted ? "none" : "translateY(20px)",
            opacity: mounted ? 1 : 0,
            filter: night ? "brightness(.62) saturate(.85) hue-rotate(-6deg)" : "none",
            transitionProperty: "transform, opacity, filter",
          }}
        >
          <span className="absolute left-1 top-0.5 z-[3] h-14 w-14 overflow-hidden rounded-full border-[3px] border-white shadow-[0_6px_14px_rgba(55,48,35,0.22)]">
            {thumbImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbImg} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="block h-full w-full" style={vibeBackdrop(label)} />
            )}
          </span>
          <button
            aria-label="Location"
            className="absolute right-1 top-1 z-[3] flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white/85 shadow-[0_6px_14px_rgba(55,48,35,0.18)] backdrop-blur"
          >
            <MapPin className="h-[18px] w-[18px] fill-[#521B2D] text-[#521B2D]" />
          </button>

          <h1 className="pt-[62px] px-1 font-editorial text-[44px] font-extrabold leading-[0.95] tracking-[-1.5px]">
            {label}
          </h1>
          <div className="px-[5px] pb-4 pt-[9px] text-xs font-bold uppercase tracking-[0.55em] opacity-40">{month}</div>

          <div className="relative aspect-[4/3] overflow-hidden rounded-[26px] bg-[#DCCDC2] shadow-[0_18px_40px_rgba(55,48,35,0.22)]">
            {heroImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={heroImg} alt={label} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full" style={vibeBackdrop(label)} />
            )}
            <button
              onClick={() => events[0] && router.push(`/campaign/${events[0].code}/event`)}
              disabled={events.length === 0}
              aria-label="Open first event"
              className="absolute bottom-4 left-4 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-white/92 text-[#2A0C16] shadow-[0_8px_18px_rgba(40,34,24,0.26)] backdrop-blur transition-transform active:scale-90 disabled:opacity-40"
            >
              <Play className="h-[22px] w-[22px] fill-current" />
            </button>
            <button
              onClick={() => setNight((v) => !v)}
              aria-label="Toggle mood"
              className="absolute bottom-4 right-4 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-white/92 text-[#2A0C16] shadow-[0_8px_18px_rgba(40,34,24,0.26)] backdrop-blur transition-transform active:scale-90"
            >
              <Moon className="h-[22px] w-[22px] fill-current" />
            </button>
          </div>
        </div>
      </div>

      {/* event list */}
      <div className="flex-1 px-[18px] pb-7 pt-1">
        <h3 className="mb-[14px] mt-[26px] px-1 text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#521B2D] opacity-80">
          {events.length ? `${events.length} ${events.length === 1 ? "event" : "events"}` : "Events"}
        </h3>

        {events.length === 0 ? (
          <p className="px-1 py-5 text-center text-[15px] opacity-55">No events in {label} yet — check back soon.</p>
        ) : (
          <div className="flex flex-col gap-[14px]">
            {events.map((event) => {
              const date = event.startDate ? formatEventDateIST(event.startDate, "d MMM") : "TBA";
              const time = event.startDate ? formatEventDateIST(event.startDate, "h:mm a") : null;
              const price = event.isPaid && event.priceAmount ? `₹${event.priceAmount.toLocaleString("en-IN")}` : "Free";
              return (
                <Link
                  key={event.id}
                  href={`/campaign/${event.code}/event`}
                  className="block overflow-hidden rounded-[20px] bg-[#FBF8F4] shadow-[0_6px_20px_rgba(55,48,35,0.09)] transition-transform active:scale-[0.98]"
                >
                  <div className="relative aspect-[16/7] w-full overflow-hidden bg-[#DCCDC2]">
                    {event.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={event.imageUrl} alt={event.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#7A2E45] to-[#3D1321] text-sm font-medium text-white/80">
                        {event.name}
                      </div>
                    )}
                    <span className="absolute right-3 top-3 rounded-full bg-black/60 px-[11px] py-[5px] text-[13px] font-extrabold text-white backdrop-blur">
                      {price}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3.5">
                    <div className="flex flex-col gap-[3px]">
                      <b className="text-[17px] font-extrabold text-[#2A0C16]">{event.name}</b>
                      {event.venue && <span className="text-[13px] font-medium opacity-60">{event.venue}</span>}
                    </div>
                    <div className="flex items-center justify-between border-t border-black/[0.08] pt-2.5">
                      <span className="text-xs font-bold uppercase tracking-[0.02em] opacity-50">
                        {date}
                        {time ? ` · ${time}` : ""}
                      </span>
                      {event.organizerName && (
                        <span className="text-xs font-semibold opacity-55">{event.organizerName}</span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
