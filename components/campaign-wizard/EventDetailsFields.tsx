"use client";

import { X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { MediaUploadStep } from "./MediaUploadStep";
import { VIBE_LABELS } from "@/lib/vibes";

export type EventDetailsValue = {
  detailBannerUrl: string | null;
  durationLabel: string;
  ageGroup: string;
  language: string;
  genre: string;
  bestSuitedFor: string;
  tags: string[];
  isPaid: boolean;
  priceAmount: string; // raw numeric input, kept as string for the field
  fillingFast: boolean;
  category: string; // which "Browse by Vibe" tile this event shows under on the storefront ("" = none)
};

export const EMPTY_EVENT_DETAILS: EventDetailsValue = {
  detailBannerUrl: null,
  durationLabel: "",
  ageGroup: "",
  language: "",
  genre: "",
  bestSuitedFor: "",
  tags: [],
  isPaid: false,
  priceAmount: "",
  fillingFast: false,
  category: "",
};

/** The BookMyShow-style info panel fields — duration/age group/language/
 *  genre/tags/price/filling-fast — shared between Quick Create's Storefront
 *  Basics step and Manage Campaign's Details tab so both stay in sync. */
export function EventDetailsFields({
  campaignId,
  value,
  onChange,
}: {
  campaignId: string;
  value: EventDetailsValue;
  onChange: (next: EventDetailsValue) => void;
}) {
  function set<K extends keyof EventDetailsValue>(key: K, v: EventDetailsValue[K]) {
    onChange({ ...value, [key]: v });
  }

  function addTag(raw: string) {
    const tag = raw.trim();
    if (!tag || value.tags.includes(tag)) return;
    set("tags", [...value.tags, tag]);
  }

  function removeTag(tag: string) {
    set(
      "tags",
      value.tags.filter((t) => t !== tag)
    );
  }

  return (
    <div className="space-y-5">
      <MediaUploadStep
        campaignId={campaignId}
        kind="eventDetailBanner"
        title="Event Details Banner"
        description="Wide banner shown at the top of the event details page. Recommended size 1600×900px (16:9) — different from the storefront poster above."
        existingUrl={value.detailBannerUrl}
        existingType={value.detailBannerUrl ? "IMAGE" : null}
        onUploaded={(url) => set("detailBannerUrl", url)}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Duration</label>
          <Input value={value.durationLabel} onChange={(e) => set("durationLabel", e.target.value)} placeholder="e.g. 1 Hour" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Age Group</label>
          <Input value={value.ageGroup} onChange={(e) => set("ageGroup", e.target.value)} placeholder="e.g. All age groups" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Language</label>
          <Input value={value.language} onChange={(e) => set("language", e.target.value)} placeholder="e.g. Telugu" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Genre / Event Type</label>
          <Input value={value.genre} onChange={(e) => set("genre", e.target.value)} placeholder="e.g. Music / Spiritual" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Best Suited For</label>
          <Input
            value={value.bestSuitedFor}
            onChange={(e) => set("bestSuitedFor", e.target.value)}
            placeholder="e.g. Devotional Music Lovers"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Browse by Vibe</label>
          <select
            value={value.category}
            onChange={(e) => set("category", e.target.value)}
            className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
          >
            <option value="">None</option>
            {VIBE_LABELS.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-ink-500">Which "Browse by Vibe" tile this event appears under on the homepage.</p>
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Tags</label>
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-mist-200 bg-white px-3 py-2.5 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-400/30">
          {value.tags.map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-1 rounded-full bg-mist-100 px-2.5 py-1 text-xs font-medium text-ink-700"
            >
              {tag}
              <button type="button" onClick={() => removeTag(tag)} className="text-ink-500 hover:text-danger">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <input
            placeholder={value.tags.length ? "Add another…" : "e.g. Concerts, press Enter"}
            className="min-w-[120px] flex-1 border-0 bg-transparent py-0.5 text-sm text-ink-900 placeholder:text-ink-500/50 focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag(e.currentTarget.value);
                e.currentTarget.value = "";
              } else if (e.key === "Backspace" && !e.currentTarget.value && value.tags.length) {
                removeTag(value.tags[value.tags.length - 1]);
              }
            }}
            onBlur={(e) => {
              addTag(e.currentTarget.value);
              e.currentTarget.value = "";
            }}
          />
        </div>
        <p className="mt-1 text-xs text-ink-500">Shown as pills under the banner, e.g. Concerts, Music Shows.</p>
      </div>

      <div className="rounded-xl2 border border-mist-200 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-ink-900">Paid Event</p>
            <p className="mt-0.5 text-xs text-ink-500">
              Off shows "Free" on the details page. On asks for an amount to display — Book Now still runs your free
              registration flow, no payment is collected.
            </p>
          </div>
          <Toggle checked={value.isPaid} onChange={(v) => set("isPaid", v)} />
        </div>
        {value.isPaid && (
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Price (₹)</label>
            <Input
              value={value.priceAmount}
              onChange={(e) => set("priceAmount", e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              placeholder="e.g. 399"
              className="max-w-[160px]"
            />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-xl2 border border-mist-200 p-4">
        <div>
          <p className="text-sm font-medium text-ink-900">"Filling Fast" Badge</p>
          <p className="mt-0.5 text-xs text-ink-500">Shows an urgency badge next to the price on the details page.</p>
        </div>
        <Toggle checked={value.fillingFast} onChange={(v) => set("fillingFast", v)} />
      </div>
    </div>
  );
}
