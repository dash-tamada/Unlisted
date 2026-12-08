"use client";

import { useState } from "react";
import { ThumbsUp, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/** Anonymous "I'm Interested" tap — no login required. Identity is a
 *  device cookie the API sets on first tap; tapping again un-interests.
 *  Server component passes down the count/state it already computed from
 *  the request's cookies, so this renders correctly on first paint with
 *  no loading flash, then updates optimistically on click. */
export function InterestButton({
  code,
  initialCount,
  initialInterested,
  light = false,
}: {
  code: string;
  initialCount: number;
  initialInterested: boolean;
  /** Use on white/cream backgrounds (e.g. the event details page) instead
   *  of the default dark-theme styling (quiz/wheel screens). */
  light?: boolean;
}) {
  const [count, setCount] = useState(initialCount);
  const [interested, setInterested] = useState(initialInterested);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    // optimistic update
    const nextInterested = !interested;
    setInterested(nextInterested);
    setCount((c) => Math.max(0, c + (nextInterested ? 1 : -1)));
    try {
      const res = await fetch(`/api/public/campaigns/${code}/interest`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setInterested(data.interested);
        setCount(data.count);
      } else {
        // revert on failure
        setInterested(!nextInterested);
        setCount((c) => Math.max(0, c + (nextInterested ? -1 : 1)));
      }
    } catch {
      setInterested(!nextInterested);
      setCount((c) => Math.max(0, c + (nextInterested ? -1 : 1)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className={cn("flex items-center gap-1.5 text-xs", light ? "text-ink-500" : "text-white/50")}>
        <ThumbsUp className="h-3.5 w-3.5" />
        {count} {count === 1 ? "person is" : "are"} interested
      </span>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
          interested
            ? "border-danger/40 bg-danger/10 text-danger"
            : light
              ? "border-mist-200 text-ink-600 hover:border-ink-300 hover:text-ink-900"
              : "border-white/20 text-white/80 hover:border-white/40 hover:text-white"
        )}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ThumbsUp className={cn("h-3 w-3", interested && "fill-current")} />}
        {interested ? "Interested" : "I'm Interested"}
      </button>
    </div>
  );
}
