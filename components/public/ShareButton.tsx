"use client";

import { useState } from "react";
import { Share2, Check } from "lucide-react";
import { cn } from "@/lib/cn";

export function ShareButton({ title, light = false }: { title: string; light?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = window.location.href;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // user cancelled or share failed — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // no-op — clipboard unavailable, nothing more we can do silently
    }
  }

  if (light) {
    return (
      <button
        type="button"
        onClick={handleShare}
        className="eyebrow flex shrink-0 items-center gap-2 rounded-sm border border-glass-stroke px-3.5 py-2 !text-[10px] !tracking-[0.25em] text-on-surface-variant transition-colors hover:border-primary hover:text-primary"
      >
        <span className="flex h-5 w-5 items-center justify-center text-primary">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
        </span>
        {copied ? "Copied" : "Share"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label="Share this event"
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15"
      )}
    >
      {copied ? <Check className="h-4.5 w-4.5" /> : <Share2 className="h-4.5 w-4.5" />}
    </button>
  );
}
