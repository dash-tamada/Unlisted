"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2, Maximize2, Minimize2, PartyPopper } from "lucide-react";
import { computeSpinTargetRotation, DEFAULT_SPIN_DURATION_MS } from "@/lib/wheel-rotation";

// How often the Display Screen polls for state — short enough that the
// spin feels immediate, long enough to run for hours at a live event
// without hammering the API. See lib/wheel-display.ts for why polling was
// chosen over a push-based realtime service (no such infra exists in this
// codebase today).
const POLL_INTERVAL_MS = 1200;

const PEG_COUNT = 20;
const PEGS = Array.from({ length: PEG_COUNT }, (_, i) => (360 / PEG_COUNT) * i);

type CampaignInfo = {
  name: string;
  logoUrl: string | null;
  wheelImageUrl: string | null;
  segments: { label: string }[];
};

type StateView =
  | { status: "READY"; joinToken: string; campaign: CampaignInfo; joinUrl: string | null }
  | { status: "CONNECTED"; participantFirstName: string | null; campaign: CampaignInfo; joinUrl: string | null }
  | {
      status: "SPINNING";
      spinSegmentIndex: number;
      spinRewardWon: string;
      spinStartedAt: string;
      spinDurationMs: number;
      campaign: CampaignInfo;
      joinUrl: string | null;
    }
  | {
      status: "RESULT";
      spinSegmentIndex: number;
      spinRewardWon: string;
      spinStartedAt: string;
      spinDurationMs: number;
      resultShownAt: string;
      campaign: CampaignInfo;
      joinUrl: string | null;
    };

/** The external "big screen" half of the Dual-Screen Spin Wheel (spec
 *  sections 4-16) — opened by event staff on a TV/LED/projector, no admin
 *  chrome, reachable with just this unguessable session id (same
 *  "unguessable id is the access control" model as the ticket/order
 *  pages). Polls GET .../wheel-display/[sessionId]/state and renders
 *  whichever of the 4 states (READY/CONNECTED/SPINNING/RESULT) that
 *  endpoint's own lazy state machine (lib/wheel-display.ts) reports —
 *  this page never decides anything itself, including the spin result. */
export default function WheelDisplayPage() {
  const params = useParams<{ code: string; sessionId: string }>();
  const containerRef = useRef<HTMLDivElement>(null);
  const lastSpinStartedAtRef = useRef<string | null>(null);

  const [state, setState] = useState<StateView | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/public/campaigns/${params.code}/wheel-display/${params.sessionId}/state`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok) {
          setErrorMsg(data.error || "This display screen link is no longer valid.");
          return;
        }
        setErrorMsg(null);
        setState(data);

        // Compute the target rotation the first time this poll sees a given
        // spin — whether it caught it mid-spin (status SPINNING, the normal
        // case) or landed on it after the fact (status RESULT directly,
        // e.g. this page just mounted/refreshed partway through — spec
        // section 22: restore the latest known state, don't fabricate a new
        // result). Either way there's exactly one authoritative result to
        // reflect; the *animation* only plays out visibly in the SPINNING
        // case, since the wheel below stays mounted continuously from
        // CONNECTED onward so a real "before" frame always exists for the
        // CSS transition to animate from (rather than the DOM node itself
        // being created for the first time already at its final angle,
        // which is what used to make the spin look like an instant jump).
        if ((data.status === "SPINNING" || data.status === "RESULT") && data.spinStartedAt !== lastSpinStartedAtRef.current) {
          lastSpinStartedAtRef.current = data.spinStartedAt;
          const totalSegments = (data.campaign?.segments || []).length || 1;
          setRotation((r) => computeSpinTargetRotation(r, data.spinSegmentIndex, totalSegments));
        }
      } catch {
        if (!cancelled) setErrorMsg("Connection lost — retrying…");
      }
    }

    poll();
    const t = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code, params.sessionId]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  const campaign = state?.campaign;
  const spinDurationMs = (state && "spinDurationMs" in state ? state.spinDurationMs : null) ?? DEFAULT_SPIN_DURATION_MS;
  const showWheel = state?.status === "CONNECTED" || state?.status === "SPINNING" || state?.status === "RESULT";

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_0%,#1a1f33,#05060c_65%)] px-6 py-10 text-white"
    >
      <button
        type="button"
        onClick={toggleFullscreen}
        className="absolute right-5 top-5 z-20 flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/70 backdrop-blur transition-colors hover:bg-white/10"
      >
        {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
      </button>

      {campaign?.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={campaign.logoUrl} alt="" className="absolute left-6 top-6 z-20 h-10 w-auto opacity-90" />
      )}

      {errorMsg && !state ? (
        <p className="text-sm text-white/60">{errorMsg}</p>
      ) : !state ? (
        <Loader2 className="h-8 w-8 animate-spin text-white/40" />
      ) : state.status === "READY" ? (
        <div className="flex flex-col items-center text-center">
          {campaign?.name && <p className="mb-2 text-sm uppercase tracking-[0.2em] text-white/50">{campaign.name}</p>}
          <h1 className="font-display text-4xl font-bold sm:text-5xl">Scan to Spin</h1>
          <div className="mt-8 rounded-3xl bg-white p-5 shadow-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              // Versioned with the session's current joinToken (spec: "generate
              // a unique QR code every time") — the token rotates every time
              // this session cycles back to READY, so this src changes and the
              // browser is forced to fetch the fresh PNG instead of serving a
              // cached image for a QR that's no longer valid.
              src={`/api/public/campaigns/${params.code}/wheel-display/${params.sessionId}/qrcode?v=${encodeURIComponent(state.joinToken)}`}
              alt="Scan to join the Spin Wheel"
              className="h-64 w-64 sm:h-80 sm:w-80"
            />
          </div>
          <p className="mt-6 text-sm text-white/60">Scan the QR code with your phone to participate</p>
        </div>
      ) : showWheel ? (
        <div className="flex flex-col items-center text-center">
          {state.status === "CONNECTED" && (
            <>
              <div className="mb-4 h-3.5 w-3.5 animate-pulse rounded-full bg-success" />
              <h1 className="font-display text-3xl font-bold sm:text-4xl">
                {state.participantFirstName ? `Hi, ${state.participantFirstName}!` : "Participant Connected"}
              </h1>
              <p className="mt-3 max-w-md text-base text-white/60">Complete the details on your phone to start the Spin Wheel.</p>
            </>
          )}

          <div className="mt-8">
            <WheelVisual
              wheelImageUrl={campaign?.wheelImageUrl || null}
              rotation={rotation}
              durationMs={spinDurationMs}
              spinning={state.status === "SPINNING"}
            />
          </div>

          {state.status === "RESULT" && (
            <div className="mt-8 flex flex-col items-center">
              <PartyPopper className="h-14 w-14 text-gold-400" />
              <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
                {state.spinRewardWon && state.spinRewardWon.toLowerCase().includes("luck") ? "So Close!" : "CONGRATULATIONS!"}
              </h1>
              {/* text-gold-300 doesn't exist in tailwind.config (gold only
                  defines 400/500/600) — was silently falling back to the
                  page's default white text instead of gold. */}
              <p className="mt-2 text-xl text-gold-400 sm:text-2xl">{state.spinRewardWon}</p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Same visual language as the mobile spin page's wheel (rim, pegs, fixed
 *  pointer) so both screens feel like the same product — just scaled up
 *  and without the tap-to-spin interaction, since this screen never
 *  initiates a spin itself.
 *
 *  Deliberately mounted continuously from CONNECTED through RESULT (see the
 *  parent's `showWheel` branch) rather than only while status === "SPINNING"
 *  — a CSS transition only animates a *change* to an already-painted style,
 *  so if this component were created fresh at the moment a spin starts, its
 *  very first paint would already show the final rotation with nothing to
 *  visibly tween from (the bug reported live: "wheel is not rotating,
 *  needle is already on the result"). Staying mounted from CONNECTED
 *  onward guarantees a real resting frame exists before any spin, so the
 *  rotation change that follows animates properly. */
function WheelVisual({
  wheelImageUrl,
  rotation,
  durationMs,
  spinning,
}: {
  wheelImageUrl: string | null;
  rotation: number;
  durationMs: number;
  spinning: boolean;
}) {
  if (!wheelImageUrl) return <Loader2 className="h-10 w-10 animate-spin text-white/40" />;

  return (
    // NOT `w-full max-w-[420px]` — every ancestor between this and the page
    // root is a `flex flex-col items-center` (cross-axis alignment other
    // than stretch, so those flex items shrink-wrap to their content
    // instead of stretching full width), so there is no definite width
    // anywhere up the tree for a percentage width to resolve against. That
    // collapsed this whole element to 0x0 in production — the rim/wheel
    // image/rotation were all still there, just invisible at zero size,
    // which is why only the peg dots and pointer (positioned with fixed
    // pixel offsets from the 0-size anchor point, so unaffected by it)
    // were visible, and why the spin looked like it "wasn't rotating."
    // `w-[min(90vw,420px)]` is a definite width computed from the
    // viewport, so it needs nothing from its ancestors to resolve.
    <div className="relative aspect-square w-[min(90vw,420px)]">
      <div
        className="absolute -bottom-6 left-1/2 h-8 w-[85%] -translate-x-1/2 rounded-full blur-xl"
        style={{ background: "radial-gradient(closest-side, rgba(0,0,0,0.6), transparent)" }}
      />
      <div
        className="absolute inset-0 rounded-full p-3 shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
        style={{
          background:
            "conic-gradient(from -45deg, #f4f4f5, #a1a1aa 15%, #f4f4f5 30%, #71717a 45%, #f4f4f5 60%, #a1a1aa 75%, #f4f4f5 90%, #71717a 100%)",
        }}
      >
        <div
          className="relative h-full w-full overflow-hidden rounded-full bg-ink-900"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: `transform ${durationMs}ms cubic-bezier(0.17, 0.67, 0.12, 0.99)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={wheelImageUrl} alt="Prize wheel" className="h-full w-full object-cover" style={{ transform: "scale(1.15)" }} />
          <div
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              background: "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.5), rgba(255,255,255,0.1) 30%, transparent 60%)",
            }}
          />
        </div>
      </div>

      <div className="absolute inset-0 z-10">
        {PEGS.map((angle, i) => (
          <div
            key={i}
            className="absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-full"
            style={{
              transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-202px)`,
              background: "radial-gradient(circle at 35% 30%, #fff8e1, #f5c451 55%, #b8860b 100%)",
              boxShadow: "0 0 4px rgba(0,0,0,0.6)",
            }}
          />
        ))}
      </div>

      <div className={`absolute left-1/2 top-[-10px] z-20 -translate-x-1/2 ${spinning ? "animate-wheel-tick" : ""}`} style={{ transformOrigin: "50% 15%" }}>
        <div
          className="h-12 w-9"
          style={{
            background: "linear-gradient(180deg, #fff 0%, #e5e5e5 60%, #b0b0b0 100%)",
            clipPath: "polygon(50% 100%, 0% 15%, 20% 0%, 80% 0%, 100% 15%)",
            filter: "drop-shadow(0 4px 4px rgba(0,0,0,0.6))",
          }}
        />
      </div>
    </div>
  );
}
