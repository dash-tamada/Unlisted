"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * About copy with a Read more toggle.
 *
 * Scoped to the event page rather than reusing components/public/ReadMore,
 * which is written in the admin ink/mist palette and is live on the landing
 * screen — retoning it there to fix this page would be a change to a surface
 * nobody asked me to touch.
 *
 * Clamped by line count, not character count: truncating on characters cuts
 * mid-word and collapses differently depending on how wide the column
 * happens to be.
 */
export function EventAbout({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  // Only worth a toggle if there is plausibly something hidden. Below this
  // the button appears and then reveals nothing, which reads as broken.
  const canExpand = text.length > 240;

  return (
    <div>
      <p
        className={cn(
          "max-w-prose whitespace-pre-line font-ui text-body-md leading-relaxed text-on-surface-variant",
          canExpand && !expanded && "line-clamp-3"
        )}
      >
        {text}
      </p>

      {canExpand && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-2 inline-flex items-center gap-1 font-ui text-label-md text-on-surface transition-opacity duration-quick hover:opacity-70"
        >
          {expanded ? "Show less" : "Read more"}
          <ChevronDown className={cn("h-4 w-4 transition-transform duration-quick", expanded && "rotate-180")} />
        </button>
      )}
    </div>
  );
}
