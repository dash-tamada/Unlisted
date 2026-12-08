"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

export function ReadMore({ text, limit = 260 }: { text: string; limit?: number }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > limit;
  const shown = expanded || !isLong ? text : text.slice(0, limit).trimEnd() + "…";

  return (
    <div className="max-w-prose">
      <p className="whitespace-pre-line text-[15px] leading-[1.75] text-ink-700">{shown}</p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-ink-500 transition-colors hover:text-ink-900"
        >
          {expanded ? "Show less" : "Read more"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
        </button>
      )}
    </div>
  );
}
