"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { PartyPopper, Gift, CheckCircle2, XCircle, Loader2, BadgeCheck } from "lucide-react";
import { Unavailable } from "@/components/public/Unavailable";
import { REWARD_CLAIM_REVEAL_DELAY_MS } from "@/lib/reward-claim-constants";

type Result = {
  type: "QUIZ" | "SPIN_WHEEL";
  rewardWon: string | null;
  score: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  percentage: number;
};

type Claim = {
  id: string;
  code: string;
  rewardLabel: string;
  status: "ISSUED" | "REDEEMED";
  redeemedAt: string | null;
};

export default function ResultPage() {
  const params = useParams<{ code: string }>();
  const [result, setResult] = useState<Result | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [codeRevealed, setCodeRevealed] = useState(false);

  useEffect(() => {
    fetch(`/api/public/campaigns/${params.code}/result`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "No result found.");
          return;
        }
        setResult(data.result);
        setClaim(data.claim ?? null);
      })
      .catch(() => setError("No result found."))
      .finally(() => setLoading(false));
  }, [params.code]);

  // The prize this participant won is the moment — it gets the screen to
  // itself first. Only once that has landed does the collection code slide
  // in underneath, so the reveal isn't immediately buried under a QR and
  // counter instructions. A returning participant who already collected
  // their prize skips the hold entirely: they're here to check a receipt,
  // not to be celebrated at again.
  useEffect(() => {
    if (!claim) return;
    if (claim.status === "REDEEMED") {
      setCodeRevealed(true);
      return;
    }
    const timer = setTimeout(() => setCodeRevealed(true), REWARD_CLAIM_REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [claim]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4]">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/50" />
      </div>
    );
  }

  if (error || !result) {
    return <Unavailable message={error || "No result found for this campaign."} />;
  }

  const isWheel = result.type === "SPIN_WHEEL";
  const collected = claim?.status === "REDEEMED";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4] px-4 py-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md rounded-xl2 border border-mist-200 bg-white p-6 text-center shadow-soft sm:p-10"
      >
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.15, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-gold-400/20 text-gold-600"
        >
          {isWheel ? <Gift className="h-7 w-7" /> : <PartyPopper className="h-7 w-7" />}
        </motion.div>

        {isWheel ? (
          <p className="text-sm text-ink-500">The wheel has spoken.</p>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold text-ink-900">Congratulations!</h1>
            <p className="mt-1 text-sm text-ink-500">You've completed the quiz.</p>
          </>
        )}

        {isWheel ? (
          // The reward text is whatever the admin typed for this segment —
          // it might be a prize, or it might be a "better luck next time"
          // consolation slice, so we don't wrap it in a "You Won" label
          // that would contradict a non-winning outcome.
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.35, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="my-8"
          >
            <p className="text-balance font-display text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">
              {result.rewardWon || "Thanks for spinning!"}
            </p>
          </motion.div>
        ) : (
          <>
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.35, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="my-8"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Your Score</p>
              <p className="mt-1 font-display text-5xl font-bold tracking-tight text-ink-900 sm:text-6xl">
                {result.score}
                <span className="text-2xl text-ink-500 sm:text-3xl"> / {result.totalQuestions}</span>
              </p>
              <p className="mt-2 text-lg font-semibold text-[#521B2D]">{result.percentage.toFixed(1)}%</p>
            </motion.div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-mist-200 bg-mist-50 p-4">
                <div className="flex items-center justify-center gap-1.5 text-success">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="text-xl font-semibold">{result.correctCount}</span>
                </div>
                <p className="mt-1 text-[11px] text-ink-500">Correct Answers</p>
              </div>
              <div className="rounded-xl border border-mist-200 bg-mist-50 p-4">
                <div className="flex items-center justify-center gap-1.5 text-danger">
                  <XCircle className="h-4 w-4" />
                  <span className="text-xl font-semibold">{result.incorrectCount}</span>
                </div>
                <p className="mt-1 text-[11px] text-ink-500">Incorrect Answers</p>
              </div>
            </div>
          </>
        )}

        {claim && (
          <AnimatePresence mode="wait">
            {!codeRevealed ? (
              <motion.p
                key="holding"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ delay: 0.8, duration: 0.4 }}
                className="flex items-center justify-center gap-2 text-xs text-ink-500"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Preparing your collection code…
              </motion.p>
            ) : (
              <motion.div
                key="claim"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className={`rounded-xl border p-5 ${
                  collected ? "border-mist-200 bg-mist-50" : "border-gold-400/40 bg-gold-400/5"
                }`}
              >
                {collected ? (
                  <div className="flex items-center justify-center gap-2 text-sm font-semibold text-ink-900">
                    <BadgeCheck className="h-4 w-4 text-success" />
                    Already collected
                  </div>
                ) : (
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-500">
                    Show this at the gift counter
                  </p>
                )}

                {!collected && (
                  <div className="mx-auto mt-4 w-[180px] rounded-lg border border-mist-200 bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/public/reward-claims/${claim.id}/qrcode`}
                      alt={`QR code for reward ${claim.code}`}
                      className="h-full w-full"
                    />
                  </div>
                )}

                <p className="mt-4 text-[11px] uppercase tracking-wide text-ink-500">
                  {collected ? "Collected with code" : "Or read out this code"}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-[0.3em] text-ink-900">{claim.code}</p>

                {!collected && (
                  <p className="mt-4 text-[11px] leading-relaxed text-ink-500">
                    Our team will scan the code or type it in when they hand over your{" "}
                    <span className="font-medium text-ink-700">{claim.rewardLabel}</span>. It works once — keep this
                    screen open, or note the code down before you close it.
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        )}

        <p className="mt-8 text-xs text-ink-500/70">Thank you for participating.</p>
      </motion.div>
    </div>
  );
}
