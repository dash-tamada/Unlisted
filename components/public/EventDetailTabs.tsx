"use client";

import { useState } from "react";
import { Sparkles, CheckCircle2, Building2, MapPin } from "lucide-react";
import { cn } from "@/lib/cn";

const TABS = ["About the Event", "Highlights", "Organizer"] as const;
type Tab = (typeof TABS)[number];

export function EventDetailTabs({
  description,
  tags,
  organizerName,
  venue,
}: {
  description: string | null;
  tags: string[];
  organizerName: string | null;
  venue: string | null;
}) {
  const [tab, setTab] = useState<Tab>("About the Event");

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-5 sm:p-6">
      <div className="flex gap-6 border-b border-mist-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "relative -mb-px pb-3 text-sm font-medium transition-colors",
              tab === t ? "text-[#521B2D]" : "text-ink-500 hover:text-ink-800"
            )}
          >
            {t}
            {tab === t && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#521B2D]" />}
          </button>
        ))}
      </div>

      <div className="pt-5">
        {tab === "About the Event" && (
          <>
            {description ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink-700">{description}</p>
            ) : (
              <p className="text-sm text-ink-500">No description added for this event yet.</p>
            )}
            {tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="flex items-center gap-1.5 rounded-full bg-[#7A2E45]/10 px-3 py-1.5 text-xs font-medium text-[#521B2D]"
                  >
                    <Sparkles className="h-3 w-3" /> {tag}
                  </span>
                ))}
              </div>
            )}
          </>
        )}

        {tab === "Highlights" && (
          <>
            {tags.length > 0 ? (
              <ul className="space-y-2.5">
                {tags.map((tag) => (
                  <li key={tag} className="flex items-center gap-2.5 text-sm text-ink-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#521B2D]" /> {tag}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-500">No highlights added for this event yet.</p>
            )}
          </>
        )}

        {tab === "Organizer" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-sm text-ink-700">
              <Building2 className="h-4 w-4 shrink-0 text-[#521B2D]" />
              {organizerName || "Not specified"}
            </div>
            {venue && (
              <div className="flex items-center gap-2.5 text-sm text-ink-700">
                <MapPin className="h-4 w-4 shrink-0 text-[#521B2D]" /> {venue}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
