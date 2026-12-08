"use client";

/**
 * Pass Designer — the admin surface for the Premium Pass (see
 * components/public/EventPass.tsx + lib/event-pass.ts). Configures the
 * designed, downloadable visitor pass that a booking produces, for BOTH
 * REGISTRATION and TICKETED events. Loads the current config from
 * GET /api/campaigns/[id], edits it live against a real preview of the same
 * <EventPass> the attendee sees, and saves back via PATCH.
 *
 * Sponsor logos upload straight to Vercel Blob under the campaign's own
 * media prefix (same client-upload path as MediaUploadStep) and are stored
 * as URLs inside passSponsors — they aren't campaign columns of their own.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Plus, Trash2, GripVertical, Loader2, ImagePlus, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { EventPass, type PassEvent } from "@/components/public/EventPass";
import { PassConfig, PassSponsor, PASS_DEFAULT_THEME, normalizePassSponsors, normalizePassStringList } from "@/lib/event-pass";

const THEME_PRESETS = ["#43213A", "#0F2A43", "#123524", "#3A1D1D", "#1E1B4B", "#2B2B2B"];

const SAMPLE_HOLDER = {
  name: "Priya Sharma",
  code: "AB12CD",
  bookingId: "DEMO-1A2B3C",
  ticketTypeLabel: "General Admission",
};

type LoadedEvent = Pick<PassEvent, "name" | "organizerName" | "imageUrl" | "venue" | "startDate" | "endDate">;

export function EventPassDesigner({ campaignId }: { campaignId: string }) {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [theme, setTheme] = useState<string>(PASS_DEFAULT_THEME);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [tagline, setTagline] = useState("");
  const [validityLabel, setValidityLabel] = useState("");
  const [footerNote, setFooterNote] = useState("");
  const [categoryTags, setCategoryTags] = useState<string[]>([]);
  const [accessItems, setAccessItems] = useState<string[]>([]);
  const [sponsors, setSponsors] = useState<PassSponsor[]>([]);
  const [event, setEvent] = useState<LoadedEvent>({ name: "", organizerName: null, imageUrl: null, venue: null, startDate: null, endDate: null });

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/campaigns/${campaignId}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const c = d?.campaign;
        if (!c) {
          setLoadError("Could not load this event.");
          return;
        }
        setEnabled(c.passEnabled === true);
        setTheme(c.passTheme || PASS_DEFAULT_THEME);
        setLogoUrl(c.passLogoUrl || null);
        setTagline(c.passTagline || "");
        setValidityLabel(c.passValidityLabel || "");
        setFooterNote(c.passFooterNote || "");
        setCategoryTags(normalizePassStringList(c.passCategoryTags ?? []));
        setAccessItems(normalizePassStringList(c.passAccessItems ?? []));
        setSponsors(normalizePassSponsors(c.passSponsors ?? []));
        setEvent({
          name: c.name || "",
          organizerName: c.organizerName ?? null,
          imageUrl: c.eventDetailBannerUrl || c.eventBannerUrl || null,
          venue: c.venue ?? null,
          startDate: c.startDate ?? null,
          endDate: c.endDate ?? null,
        });
        setLoaded(true);
      })
      .catch(() => !cancelled && setLoadError("Could not load this event."));
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  // Any edit invalidates the "Saved" pill so it never lies about unsaved work.
  const dirty = useCallback(() => {
    setSaved(false);
    setSaveError(null);
  }, []);

  async function handleLogo(file: File) {
    setLogoUploading(true);
    setSaveError(null);
    try {
      const blob = await upload(`campaigns/${campaignId}/pass-logo-${Date.now()}-${file.name}`, file, {
        access: "public",
        handleUploadUrl: `/api/campaigns/${campaignId}/media/upload-token`,
      });
      setLogoUrl(blob.url);
      dirty();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Logo upload failed.");
    } finally {
      setLogoUploading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passEnabled: enabled,
          passTheme: theme.trim() || null,
          passLogoUrl: logoUrl,
          passTagline: tagline.trim() || null,
          passValidityLabel: validityLabel.trim() || null,
          passFooterNote: footerNote.trim() || null,
          passCategoryTags: categoryTags,
          passAccessItems: accessItems,
          passSponsors: sponsors,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Could not save the pass.");
        return;
      }
      setSaved(true);
    } catch {
      setSaveError("Could not save the pass — please try again.");
    } finally {
      setSaving(false);
    }
  }

  const previewConfig: PassConfig = {
    enabled: true,
    theme,
    logoUrl,
    tagline: tagline.trim() || null,
    validityLabel: validityLabel.trim() || null,
    footerNote: footerNote.trim() || null,
    categoryTags,
    accessItems,
    sponsors,
  };

  if (loadError) {
    return <p className="text-sm text-danger">{loadError}</p>;
  }
  if (!loaded) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-ink-500/40" />
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      {/* ── Editor ─────────────────────────────────────────────────── */}
      <div className="space-y-6">
        <div className="flex items-center justify-between rounded-xl2 border border-mist-200 bg-white px-4 py-3.5">
          <div>
            <p className="text-sm font-semibold text-ink-900">Premium pass</p>
            <p className="text-xs text-ink-500">Show a designed, downloadable visitor pass after every booking.</p>
          </div>
          <Toggle
            checked={enabled}
            onChange={(v) => {
              setEnabled(v);
              dirty();
            }}
          />
        </div>

        <div className={enabled ? "space-y-6" : "space-y-6 pointer-events-none opacity-50"}>
          {/* Theme */}
          <Section title="Theme colour" hint="The pass background. Text is auto-styled light on top.">
            <div className="flex flex-wrap items-center gap-2.5">
              {THEME_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setTheme(c);
                    dirty();
                  }}
                  className={`h-9 w-9 rounded-full ring-2 ring-offset-2 transition ${theme.toLowerCase() === c.toLowerCase() ? "ring-ink-900" : "ring-transparent"}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Theme ${c}`}
                />
              ))}
              <label className="ml-1 inline-flex items-center gap-2 text-xs text-ink-500">
                <input
                  type="color"
                  value={theme}
                  onChange={(e) => {
                    setTheme(e.target.value);
                    dirty();
                  }}
                  className="h-9 w-9 cursor-pointer rounded-full border border-mist-200 bg-white p-0.5"
                />
                Custom
              </label>
            </div>
          </Section>

          {/* Logo */}
          <Section title="Event logo" hint="Shown on the pass next to the QR. A transparent PNG works best on the dark background.">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-mist-200" style={{ backgroundColor: theme }}>
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt="Event logo" className="h-full w-full object-contain p-1.5" />
                ) : (
                  <ImagePlus className="h-5 w-5 text-white/40" />
                )}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-mist-200 bg-white px-4 py-2 text-sm font-semibold text-ink-800 hover:bg-mist-50">
                {logoUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                {logoUrl ? "Replace logo" : "Upload logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLogo(f);
                    e.target.value = "";
                  }}
                />
              </label>
              {logoUrl && (
                <button type="button" onClick={() => { setLogoUrl(null); dirty(); }} className="text-xs text-ink-500 hover:text-danger">
                  Remove
                </button>
              )}
            </div>
          </Section>

          {/* Text fields */}
          <Section title="Tagline" hint="Short line under “Welcome to {event}”.">
            <Input
              value={tagline}
              onChange={(e) => {
                setTagline(e.target.value);
                dirty();
              }}
              placeholder="Design for the people. Powered by the community."
              maxLength={160}
            />
          </Section>

          <Section title="Validity line" hint="Leave blank to auto-fill from the event date.">
            <Input
              value={validityLabel}
              onChange={(e) => {
                setValidityLabel(e.target.value);
                dirty();
              }}
              placeholder="Valid for Day 3 | 20 September 2026"
              maxLength={120}
            />
          </Section>

          {/* Category chips */}
          <Section title="Highlight chips" hint="Small gold chips across the pass (e.g. 200+ Exhibitors, Furniture, Lighting).">
            <ListEditor items={categoryTags} onChange={(v) => { setCategoryTags(v); dirty(); }} placeholder="Add a highlight…" maxItems={12} />
          </Section>

          {/* Access list */}
          <Section title="Access includes" hint="“This pass gives you access to” bullet list.">
            <ListEditor items={accessItems} onChange={(v) => { setAccessItems(v); dirty(); }} placeholder="Add an access item…" maxItems={16} />
          </Section>

          {/* Sponsors */}
          <Section title="Sponsors" hint="Grouped by tier in the white footer band. Upload a logo or leave it as a text name.">
            <SponsorEditor campaignId={campaignId} sponsors={sponsors} onChange={(v) => { setSponsors(v); dirty(); }} />
          </Section>

          {/* Footer note */}
          <Section title="Footer note" hint="Fine print at the foot of the pass.">
            <textarea
              value={footerNote}
              onChange={(e) => {
                setFooterNote(e.target.value);
                dirty();
              }}
              rows={2}
              maxLength={280}
              placeholder="Please show this digital pass at the entrance counters. Admits one — non-transferable."
              className="w-full rounded-xl2 border border-mist-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none placeholder:text-ink-500/50 focus:border-brand-400 focus:ring-2 focus:ring-brand-400/20"
            />
          </Section>
        </div>

        <div className="flex items-center gap-3 border-t border-mist-200 pt-4">
          <Button onClick={handleSave} loading={saving}>
            Save pass
          </Button>
          {saved && (
            <span className="inline-flex items-center gap-1.5 text-sm text-success">
              <Check className="h-4 w-4" /> Saved
            </span>
          )}
          {saveError && (
            <span className="inline-flex items-center gap-1.5 text-sm text-danger">
              <AlertCircle className="h-4 w-4" /> {saveError}
            </span>
          )}
        </div>
      </div>

      {/* ── Live preview ───────────────────────────────────────────── */}
      <div className="lg:sticky lg:top-4 lg:self-start">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-500">Live preview</p>
        <div className="rounded-2xl bg-[#F6F0E9] p-4">
          <EventPass
            config={previewConfig}
            event={{ ...event, priceLabel: SAMPLE_HOLDER.ticketTypeLabel }}
            holder={{ ...SAMPLE_HOLDER, qrUrl: `/api/campaigns/${campaignId}/storefront-qrcode` }}
          />
        </div>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm font-semibold text-ink-900">{title}</p>
      {hint && <p className="mb-2 mt-0.5 text-xs text-ink-500">{hint}</p>}
      <div className={hint ? "" : "mt-2"}>{children}</div>
    </div>
  );
}

/** A simple add/remove list of short strings (chips or bullets). */
function ListEditor({
  items,
  onChange,
  placeholder,
  maxItems,
}: {
  items: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  maxItems: number;
}) {
  const [draft, setDraft] = useState("");

  function add() {
    const next = normalizePassStringList([...items, draft], maxItems);
    onChange(next);
    setDraft("");
  }

  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {items.map((item, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-mist-100 py-1 pl-3 pr-1.5 text-sm text-ink-800">
              {item}
              <button
                type="button"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                className="flex h-5 w-5 items-center justify-center rounded-full text-ink-500 hover:bg-mist-300 hover:text-ink-900"
                aria-label={`Remove ${item}`}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {items.length < maxItems && (
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (draft.trim()) add();
              }
            }}
            placeholder={placeholder}
            maxLength={120}
          />
          <Button type="button" variant="secondary" onClick={add} disabled={!draft.trim()}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      )}
    </div>
  );
}

/** Sponsor rows: tier + name + optional uploaded logo. */
function SponsorEditor({
  campaignId,
  sponsors,
  onChange,
}: {
  campaignId: string;
  sponsors: PassSponsor[];
  onChange: (v: PassSponsor[]) => void;
}) {
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputs = useRef<(HTMLInputElement | null)[]>([]);

  function update(i: number, patch: Partial<PassSponsor>) {
    onChange(sponsors.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  async function handleLogo(i: number, file: File) {
    setUploadError(null);
    setUploadingIndex(i);
    try {
      const blob = await upload(`campaigns/${campaignId}/pass-sponsor-${Date.now()}-${file.name}`, file, {
        access: "public",
        handleUploadUrl: `/api/campaigns/${campaignId}/media/upload-token`,
      });
      update(i, { logoUrl: blob.url });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Logo upload failed.");
    } finally {
      setUploadingIndex(null);
    }
  }

  return (
    <div className="space-y-3">
      {uploadError && (
        <p className="flex items-center gap-1.5 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5" /> {uploadError}
        </p>
      )}
      {sponsors.map((s, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl2 border border-mist-200 bg-white p-2.5">
          <GripVertical className="mt-2 h-4 w-4 shrink-0 text-ink-500/40" />
          <div className="flex-1 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Input value={s.tier} onChange={(e) => update(i, { tier: e.target.value })} placeholder="Tier (e.g. Gold Sponsor)" maxLength={60} />
              <Input value={s.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="Sponsor name" maxLength={80} />
            </div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-11 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-mist-200 bg-mist-50">
                {s.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.logoUrl} alt={s.name || "Sponsor"} className="h-full w-full object-contain p-1" />
                ) : (
                  <ImagePlus className="h-4 w-4 text-ink-500/40" />
                )}
              </div>
              <input
                ref={(el) => {
                  fileInputs.current[i] = el;
                }}
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogo(i, f);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => fileInputs.current[i]?.click()}
                loading={uploadingIndex === i}
              >
                {s.logoUrl ? "Replace logo" : "Upload logo"}
              </Button>
              {s.logoUrl && (
                <button type="button" onClick={() => update(i, { logoUrl: "" })} className="text-xs text-ink-500 hover:text-danger">
                  Clear
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(sponsors.filter((_, j) => j !== i))}
            className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-500 hover:bg-danger/10 hover:text-danger"
            aria-label="Remove sponsor"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
      {sponsors.length < 40 && (
        <Button type="button" variant="secondary" onClick={() => onChange([...sponsors, { tier: "", name: "", logoUrl: "" }])}>
          <Plus className="h-4 w-4" /> Add sponsor
        </Button>
      )}
    </div>
  );
}
