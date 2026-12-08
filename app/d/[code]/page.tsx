"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, CalendarClock, Gift, Loader2, Trophy, Users } from "lucide-react";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";
import { WinnersReveal } from "@/components/public/WinnersReveal";

type DrawTheme = {
  logo: { enabled: boolean; url: string | null };
  background: { enabled: boolean; webUrl: string | null; mobileUrl: string | null };
};

// The lucky draw landing page entrants reach from their confirmation.
//
// Same page frame as the public campaign screens (#FBF8F4 ground,
// rounded-xl2 white card, shadow-soft, motion entrance) so a participant
// moving from a form to its draw stays inside one product.
//
// Readable before AND after the draw: prizes and headcount beforehand,
// winners afterwards. It has no expiry — an admin closes it by hand.

type PublicDraw = {
  name: string;
  formName?: string;
  stopped: boolean;
  drawn: boolean;
  drawAt?: string;
  drawnAt?: string | null;
  registeredCount: number;
  totalWinners?: number;
  theme?: DrawTheme;
  prizes: { id: string; title: string; winnerCount: number; description: string }[];
  winners: { id: string; maskedMobile: string; prizeTitle: string; position: number; winnerCount: number }[];
};

export default function PublicDrawPage() {
  const params = useParams<{ code: string }>();
  const [draw, setDraw] = useState<PublicDraw | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`/api/public/draws/${params.code}`);
        if (res.status === 404) {
          if (!cancelled) setNotFound(true);
          return;
        }
        const d = await res.json().catch(() => null);
        if (!cancelled && d?.draw) setDraw(d.draw);
      } catch {
        /* keep what's on screen; the poll below tries again */
      }
    }

    load();
    // Entrants sit here waiting for the result, so it refreshes itself
    // rather than asking them to reload.
    const timer = setInterval(load, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [params.code]);

  if (notFound) {
    return (
      <Shell>
        <AlertCircle className="mx-auto h-6 w-6 text-ink-500/60" />
        <p className="mt-4 text-center font-display text-lg font-semibold text-ink-900">This lucky draw doesn&apos;t exist</p>
        <p className="mt-1.5 text-center text-sm text-ink-500">Check the link and try again.</p>
      </Shell>
    );
  }
  if (!draw) {
    return (
      <Shell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-ink-500/50" />
      </Shell>
    );
  }
  if (draw.stopped) {
    return (
      <Shell>
        <AlertCircle className="mx-auto h-6 w-6 text-ink-500/60" />
        <h1 className="mt-4 text-center font-display text-xl font-semibold text-ink-900">{draw.name}</h1>
        <p className="mt-1.5 text-center text-sm text-ink-500">This lucky draw has been closed by the organiser.</p>
      </Shell>
    );
  }

  return (
    <Shell theme={draw.theme}>
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#521B2D] text-white">
          <Gift className="h-5 w-5" />
        </span>
        <h1 className="mt-4 font-display text-xl font-semibold text-ink-900">{draw.name}</h1>
        {draw.drawn ? (
          <p className="mt-1.5 text-sm text-success">
            Drawn {draw.drawnAt ? `${formatDateIST(draw.drawnAt)} at ${formatTimeIST(draw.drawnAt)}` : ""}
          </p>
        ) : (
          draw.drawAt && (
            <p className="mt-1.5 flex items-center justify-center gap-1.5 text-sm text-ink-500">
              <CalendarClock className="h-3.5 w-3.5" />
              Draw on {formatDateIST(draw.drawAt)} at {formatTimeIST(draw.drawAt)}
            </p>
          )
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-mist-200 bg-mist-50 p-4 text-center">
          <Users className="mx-auto h-4 w-4 text-ink-500/60" />
          <p className="mt-1.5 font-display text-lg font-semibold text-ink-900">{draw.registeredCount}</p>
          <p className="text-[11px] text-ink-500">Registered</p>
        </div>
        <div className="rounded-xl border border-mist-200 bg-mist-50 p-4 text-center">
          <Trophy className="mx-auto h-4 w-4 text-ink-500/60" />
          <p className="mt-1.5 font-display text-lg font-semibold text-ink-900">{draw.totalWinners ?? 0}</p>
          <p className="text-[11px] text-ink-500">Winners</p>
        </div>
      </div>

      {/* Winners — revealed as individual cards, one at a time (see
          WinnersReveal), instead of a grouped list of numbers per prize. */}
      {draw.drawn && draw.winners.length > 0 && (
        <div className="mt-6">
          <h2 className="text-xs font-medium text-ink-600">Winners</h2>
          <div className="mt-2.5">
            <WinnersReveal
              winners={draw.winners.map((w) => ({
                id: w.id,
                display: w.maskedMobile,
                prizeTitle: w.prizeTitle,
                position: w.position,
                winnerCount: w.winnerCount,
              }))}
            />
          </div>
        </div>
      )}

      <div className="mt-6">
        <h2 className="text-xs font-medium text-ink-600">Prizes</h2>
        {draw.prizes.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-mist-300 bg-mist-50 px-3.5 py-6 text-center text-xs text-ink-500">
            Prizes will be announced soon.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2.5">
            {draw.prizes.map((prize) => (
              <div key={prize.id} className="rounded-xl border border-mist-200 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-display text-sm font-semibold text-ink-900">{prize.title || "Prize"}</p>
                  <p className="shrink-0 text-[11px] text-ink-500">
                    {prize.winnerCount} winner{prize.winnerCount === 1 ? "" : "s"}
                  </p>
                </div>
                {prize.description && <p className="mt-1 text-xs text-ink-500">{prize.description}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {!draw.drawn && (
        <p className="mt-6 text-center text-[11px] text-ink-500/70">
          Keep this page — winners appear here as soon as the draw is conducted.
        </p>
      )}
    </Shell>
  );
}

/** Same page frame as the registration form (app/f/[code]) — the event's own
 *  uploaded background art and logo, so a participant who moved from the form
 *  to its draw stays in one visual world. Falls back to the plain cream
 *  ground when the form set no images (or on the loading/not-found states,
 *  which pass no theme). */
function Shell({ children, theme }: { children: React.ReactNode; theme?: DrawTheme }) {
  const web = theme?.background.enabled ? theme.background.webUrl : null;
  const mobile = theme?.background.enabled ? theme.background.mobileUrl : null;
  const logo = theme?.logo.enabled ? theme.logo.url : null;

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[#FBF8F4] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {(web || mobile) && (
        <>
          {mobile && (
            <div className="absolute inset-0 bg-cover bg-center sm:hidden" style={{ backgroundImage: `url(${mobile})` }} />
          )}
          {web && (
            <div className="absolute inset-0 hidden bg-cover bg-center sm:block" style={{ backgroundImage: `url(${web})` }} />
          )}
          <div className="absolute inset-0 bg-ink-900/25" />
        </>
      )}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo && <img src={logo} alt="" className="mx-auto mb-5 h-14 w-auto object-contain" />}
        <div className="rounded-xl2 border border-mist-200 bg-white p-6 shadow-soft sm:p-8">{children}</div>
      </motion.div>
    </div>
  );
}
