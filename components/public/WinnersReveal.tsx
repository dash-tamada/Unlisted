"use client";

import { motion } from "framer-motion";
import { Trophy } from "lucide-react";

/** One winner slot to reveal. `display` is already formatted by the caller —
 *  masked (public draw page) or the full number (admin) — so this component
 *  never decides what to show, only how it animates in. */
export type RevealWinner = {
  id: string;
  display: string;
  prizeTitle: string;
  /** 1-based rank within the prize, and the prize's total, for "Winner 2 of 3". */
  position: number;
  winnerCount: number;
};

/**
 * Winners revealed as individual cards, one at a time (staggered) rather than
 * a single grouped list of names — a prize with 3 winners shows three cards
 * appearing in sequence, not three numbers at once. Shared by the customer
 * draw page (app/d/[code]) and the admin conduct screen so both reveal the
 * same way. Purely presentational; the caller supplies the ordered list.
 */
export function WinnersReveal({ winners }: { winners: RevealWinner[] }) {
  if (winners.length === 0) {
    return <p className="text-xs text-ink-500">No winners drawn.</p>;
  }

  return (
    <motion.div
      initial="hidden"
      animate="show"
      // staggerChildren is what makes them land one after another; capped small
      // enough that a big winners list still finishes in a few seconds.
      variants={{ show: { transition: { staggerChildren: 0.28, delayChildren: 0.1 } } }}
      className="grid gap-2.5 sm:grid-cols-2"
    >
      {winners.map((w) => (
        <motion.div
          key={w.id}
          variants={{
            hidden: { opacity: 0, y: 14, scale: 0.96 },
            show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] } },
          }}
          className="flex items-center gap-3 rounded-xl border border-mist-200 bg-mist-50 p-3.5"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gold-400/20 text-gold-600">
            <Trophy className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-sm font-semibold tracking-wide text-ink-900">{w.display}</p>
            <p className="truncate text-[11px] text-ink-500">
              {w.prizeTitle || "Prize"} · Winner {w.position}
              {w.winnerCount > 1 ? ` of ${w.winnerCount}` : ""}
            </p>
          </div>
        </motion.div>
      ))}
    </motion.div>
  );
}
