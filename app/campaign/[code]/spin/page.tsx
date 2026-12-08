"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { Unavailable } from "@/components/public/Unavailable";
import { computeSpinTargetRotation, DEFAULT_SPIN_DURATION_MS } from "@/lib/wheel-rotation";

type Segment = { label: string };

// Shared with app/campaign/[code]/wheel-display/[sessionId]/page.tsx (the
// Dual-Screen external screen) via lib/wheel-rotation.ts, so the two
// screens can never independently drift on the spin duration or on which
// physical angle a given segment index lands at.
const SPIN_DURATION_MS = DEFAULT_SPIN_DURATION_MS;

// Decorative studs evenly spaced around the rim.
const PEG_COUNT = 16;
const PEGS = Array.from({ length: PEG_COUNT }, (_, i) => (360 / PEG_COUNT) * i);

export default function SpinPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wheelImageUrl, setWheelImageUrl] = useState<string | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const wheelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const MAX_ATTEMPTS = 6;

    async function load(attempt: number) {
      try {
        const res = await fetch(`/api/public/campaigns/${params.code}/wheel`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok) {
          if (attempt < MAX_ATTEMPTS) {
            setTimeout(() => load(attempt + 1), Math.min(800 * attempt, 3000));
            return;
          }
          setErrorMsg(data.error || "Unable to load the wheel.");
          setLoading(false);
          return;
        }

        if (data.submitted) {
          router.replace(`/campaign/${params.code}/result`);
          return;
        }

        if ((!data.segments || data.segments.length === 0) && attempt < MAX_ATTEMPTS) {
          setTimeout(() => load(attempt + 1), Math.min(800 * attempt, 3000));
          return;
        }

        setWheelImageUrl(data.wheelImageUrl);
        setSegments(data.segments || []);
        setLoading(false);
      } catch {
        if (cancelled) return;
        if (attempt < MAX_ATTEMPTS) {
          setTimeout(() => load(attempt + 1), 600 * attempt);
          return;
        }
        setErrorMsg("Unable to load the wheel.");
        setLoading(false);
      }
    }

    load(1);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  async function handleSpin() {
    if (spinning || segments.length === 0) return;
    setSpinning(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/public/campaigns/${params.code}/spin`, { method: "POST" });
      // Parsed defensively: a server error that escapes the route's own
      // handler comes back as an HTML error page, and letting .json() throw
      // here would drop us into the catch below, which blames the
      // participant's connection for what is actually a server fault.
      const data = await res.json().catch(() => ({}) as { error?: string });
      if (!res.ok) {
        setErrorMsg(data.error || `Could not spin the wheel (error ${res.status}).`);
        setSpinning(false);
        return;
      }

      const totalSegments: number = data.totalSegments || segments.length;
      const segmentIndex: number =
        typeof data.segmentIndex === "number" ? data.segmentIndex : Math.floor(Math.random() * totalSegments);
      const targetRotation = computeSpinTargetRotation(rotation, segmentIndex, totalSegments);
      setRotation(targetRotation);

      setTimeout(() => {
        router.replace(`/campaign/${params.code}/result`);
      }, SPIN_DURATION_MS + 200);
    } catch {
      setErrorMsg("Could not spin the wheel. Please check your connection.");
      setSpinning(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4]">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/50" />
      </div>
    );
  }

  if (errorMsg && !wheelImageUrl) {
    return <Unavailable message={errorMsg} />;
  }

  if (!wheelImageUrl || segments.length === 0) {
    return <Unavailable message="This campaign's wheel is not available right now." />;
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FBF8F4] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="flex w-full max-w-sm flex-col items-center text-center"
      >
        <h1 className="font-display text-xl font-semibold text-ink-900">Spin the Wheel</h1>
        <p className="mt-1.5 text-sm text-ink-500">Tap the wheel to spin and reveal your reward.</p>

        <div className="relative mt-10 aspect-square w-full max-w-[320px]">
          {/* Ground shadow — lifts the wheel off the background like a real object. */}
          <div
            className="absolute -bottom-4 left-1/2 h-6 w-[85%] -translate-x-1/2 rounded-full blur-md"
            style={{ background: "radial-gradient(closest-side, rgba(0,0,0,0.55), transparent)" }}
          />

          {/* Metallic rim */}
          <div
            className="absolute inset-0 rounded-full p-[9px] shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
            style={{
              background:
                "conic-gradient(from -45deg, #f4f4f5, #a1a1aa 15%, #f4f4f5 30%, #71717a 45%, #f4f4f5 60%, #a1a1aa 75%, #f4f4f5 90%, #71717a 100%)",
            }}
          >
            {/* Wheel */}
            <div
              ref={wheelRef}
              onClick={handleSpin}
              role="button"
              aria-label="Spin the wheel"
              className={`relative h-full w-full cursor-pointer overflow-hidden rounded-full bg-ink-900 ${
                spinning ? "pointer-events-none" : ""
              }`}
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.17, 0.67, 0.12, 0.99)`,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={wheelImageUrl}
                alt="Prize wheel"
                className="h-full w-full object-cover"
                style={{ transform: "scale(1.15)" }}
              />
              {/* Glossy sheen overlay — a soft highlight arcing across the upper-left, like light off curved plastic/glass. */}
              <div
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background:
                    "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.55), rgba(255,255,255,0.12) 30%, transparent 60%)",
                }}
              />
              <div className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_18px_rgba(0,0,0,0.35)]" />
            </div>
          </div>

          {/* Pegs — small studs evenly spaced around the rim, like a real prize wheel's lights. Sit on top of the rim so they're always visible. */}
          <div className="absolute inset-0 z-10">
            {PEGS.map((angle, i) => (
              <div
                key={i}
                className="absolute left-1/2 top-1/2 h-[7px] w-[7px] rounded-full"
                style={{
                  transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-153px)`,
                  background: "radial-gradient(circle at 35% 30%, #fff8e1, #f5c451 55%, #b8860b 100%)",
                  boxShadow: "0 0 3px rgba(0,0,0,0.5)",
                }}
              />
            ))}
          </div>

          {/* Pointer — fixed, doesn't rotate, marks the winning slice at the top. Wobbles while spinning like it's ticking against the pegs. */}
          <div
            className={`absolute left-1/2 top-[-6px] z-20 -translate-x-1/2 ${spinning ? "animate-wheel-tick" : ""}`}
            style={{ transformOrigin: "50% 15%" }}
          >
            <div
              className="h-8 w-6"
              style={{
                background: "linear-gradient(180deg, #fff 0%, #e5e5e5 60%, #b0b0b0 100%)",
                clipPath: "polygon(50% 100%, 0% 15%, 20% 0%, 80% 0%, 100% 15%)",
                filter: "drop-shadow(0 3px 3px rgba(0,0,0,0.5))",
              }}
            />
          </div>

          {/* Center hub / spin button — sits on top of the wheel, doesn't rotate with it. */}
          <button
            type="button"
            onClick={handleSpin}
            disabled={spinning}
            className="absolute left-1/2 top-1/2 z-20 flex h-[68px] w-[68px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-xs font-bold uppercase tracking-wide text-ink-900 shadow-[0_6px_16px_rgba(0,0,0,0.5)] transition-transform active:scale-95 disabled:opacity-95"
            style={{
              background: "radial-gradient(circle at 35% 30%, #ffffff, #e4e4e7 55%, #a1a1aa 100%)",
              border: "3px solid #f4f4f5",
            }}
          >
            {spinning ? <Loader2 className="h-5 w-5 animate-spin" /> : "Spin"}
          </button>
        </div>

        {errorMsg && <p className="mt-6 text-center text-xs text-danger">{errorMsg}</p>}

        {spinning && <p className="mt-6 text-xs text-ink-500">Good luck…</p>}
      </motion.div>
    </div>
  );
}
