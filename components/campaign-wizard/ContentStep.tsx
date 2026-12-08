"use client";

import { useState } from "react";
import { Save, Check, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { ListEditor } from "./ListEditor";
import { MediaUploadStep } from "./MediaUploadStep";

export type Prize = { title: string; description: string };
export type FaqItem = { question: string; answer: string };
export type FooterLink = { label: string; url: string };

export type ContentData = {
  organizerName: string;
  subtitle: string;
  description: string;
  themeColor: string;
  ctaText: string;
  category: string;
  venue: string;
  estimatedMinutes: string;
  startDate: string;
  endDate: string;
  prizes: Prize[];
  rules: { value: string }[];
  faq: FaqItem[];
  footerLinks: FooterLink[];
};

export function ContentStep({
  campaignId,
  logoUrl,
  onLogoUploaded,
  initial,
  onSave,
}: {
  campaignId: string;
  logoUrl: string | null;
  onLogoUploaded: (url: string) => void;
  initial: ContentData;
  onSave: (data: ContentData) => Promise<void>;
}) {
  const [data, setData] = useState<ContentData>(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof ContentData>(key: K, value: ContentData[K]) {
    setSaved(false);
    setData((d) => ({ ...d, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSave(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <div>
        <h3 className="font-display text-base font-semibold text-ink-900">Landing Page Content</h3>
        <p className="mt-1 text-sm text-ink-500">
          Optional details shown on the campaign's landing page — organizer, description, rewards, rules, and
          FAQ. Leave anything blank to hide that section for participants.
        </p>
      </div>

      <MediaUploadStep
        campaignId={campaignId}
        kind="logo"
        title="Campaign logo (optional)"
        description="A small brand mark shown at the top of the landing page. Leave empty to skip."
        existingUrl={logoUrl}
        existingType={logoUrl ? "IMAGE" : null}
        onUploaded={(url) => onLogoUploaded(url)}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Organizer name</label>
          <Input
            value={data.organizerName}
            onChange={(e) => set("organizerName", e.target.value)}
            placeholder="e.g. UNLISTEDD"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Subtitle</label>
          <Input
            value={data.subtitle}
            onChange={(e) => set("subtitle", e.target.value)}
            placeholder="A short line under the campaign name"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">
            Category <span className="font-normal text-ink-500">(shown as a pill on the storefront card)</span>
          </label>
          <Input
            value={data.category}
            onChange={(e) => set("category", e.target.value)}
            placeholder="e.g. Music, Workshop, Networking"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">
            Venue <span className="font-normal text-ink-500">(shown on the storefront card and event page)</span>
          </label>
          <Input
            value={data.venue}
            onChange={(e) => set("venue", e.target.value)}
            placeholder="e.g. HITEX Exhibition Centre, Hyderabad"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Description</label>
        <textarea
          value={data.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="What is this campaign about?"
          rows={4}
          className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
        />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Theme color</label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={data.themeColor || "#521B2D"}
              onChange={(e) => set("themeColor", e.target.value)}
              className="h-[42px] w-[42px] shrink-0 cursor-pointer rounded-lg border border-mist-200 bg-white p-1"
            />
            <Input
              value={data.themeColor}
              onChange={(e) => set("themeColor", e.target.value)}
              placeholder="#521B2D"
              className="min-w-0"
            />
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">CTA button text</label>
          <Input
            value={data.ctaText}
            onChange={(e) => set("ctaText", e.target.value)}
            placeholder="Start Participation"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Est. minutes</label>
          <Input
            type="number"
            min={1}
            max={180}
            value={data.estimatedMinutes}
            onChange={(e) => set("estimatedMinutes", e.target.value)}
            placeholder="2"
          />
        </div>
        <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-1">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Start date &amp; time</label>
            <Input type="datetime-local" value={data.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">End date &amp; time</label>
            <Input type="datetime-local" value={data.endDate} onChange={(e) => set("endDate", e.target.value)} />
          </div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-ink-600">Rewards</p>
        <ListEditor
          items={data.prizes}
          onChange={(items) => set("prizes", items)}
          fields={[
            { key: "title", placeholder: "Reward title, e.g. iPhone 15" },
            { key: "description", placeholder: "Short description", multiline: true },
          ]}
          addLabel="Add reward"
          emptyItem={{ title: "", description: "" }}
          emptyState="No rewards added — the rewards section will be hidden on the landing page."
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-ink-600">Rules</p>
        <ListEditor
          items={data.rules}
          onChange={(items) => set("rules", items)}
          fields={[{ key: "value", placeholder: "e.g. One entry per participant" }]}
          addLabel="Add rule"
          emptyItem={{ value: "" }}
          emptyState="No rules added — the rules section will be hidden on the landing page."
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-ink-600">FAQ</p>
        <ListEditor
          items={data.faq}
          onChange={(items) => set("faq", items)}
          fields={[
            { key: "question", placeholder: "Question" },
            { key: "answer", placeholder: "Answer", multiline: true },
          ]}
          addLabel="Add question"
          emptyItem={{ question: "", answer: "" }}
          emptyState="No FAQ added — the FAQ section will be hidden on the landing page."
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-ink-600">Footer links</p>
        <ListEditor
          items={data.footerLinks}
          onChange={(items) => set("footerLinks", items)}
          fields={[
            { key: "label", placeholder: "Label, e.g. Privacy Policy" },
            { key: "url", placeholder: "https://…" },
          ]}
          addLabel="Add link"
          emptyItem={{ label: "", url: "" }}
          emptyState="No footer links added."
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="flex justify-end border-t border-mist-200 pt-5">
        <Button type="button" onClick={handleSave} loading={saving} variant={saved ? "secondary" : "primary"}>
          {saved ? (
            <>
              <Check className="h-4 w-4" /> Saved
            </>
          ) : (
            <>
              <Save className="h-4 w-4" /> Save Content
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
