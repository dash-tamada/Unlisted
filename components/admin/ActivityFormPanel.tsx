"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Plus, Trash2, Upload, X, GripVertical, MessageSquare, ShieldCheck, ImageIcon, Sparkle, Save } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import {
  ACTIVITY_FIELD_TYPES,
  BACKGROUND_IMAGE_SPECS,
  LOGO_IMAGE_SPEC,
  EMPTY_ACTIVITY_FORM,
  newActivityFieldId,
  normalizeActivityFormConfig,
  type ActivityFieldType,
  type ActivityFormConfig,
} from "@/lib/activity-form";

/** The Registrations activity builder — the whole participant-facing form is
 *  defined here and saved as one blob to Campaign.activityFormConfig.
 *
 *  Four steps, in the order an organiser thinks about them: who can submit
 *  (OTP), what it looks like (background), what it asks (fields), and what
 *  happens after (confirmation message). Nothing is written until Save, so
 *  half-built forms never reach participants. */
export function ActivityFormPanel({
  initialConfig,
  /** Where Save PATCHes to, and how the body is shaped. Lets the same panel
   *  serve the one platform-wide form and (should it ever be wanted again)
   *  a per-campaign one, without forking the UI. */
  saveEndpoint,
  saveBody = (config) => ({ config }),
  uploadEndpoint,
  onSaved,
}: {
  initialConfig: unknown;
  saveEndpoint: string;
  saveBody?: (config: ActivityFormConfig) => Record<string, unknown>;
  uploadEndpoint: string;
  onSaved?: () => void;
}) {
  const initial = useMemo(() => normalizeActivityFormConfig(initialConfig), [initialConfig]);
  const [config, setConfig] = useState<ActivityFormConfig>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const dirty = JSON.stringify(config) !== JSON.stringify(initial);

  function patch(next: Partial<ActivityFormConfig>) {
    setConfig((c) => ({ ...c, ...next }));
    setSavedAt(null);
  }

  // ---- fields ----
  function updateField(index: number, changes: Partial<ActivityFormConfig["fields"][number]>) {
    const fields = config.fields.slice();
    fields[index] = { ...fields[index], ...changes };
    patch({ fields });
  }

  function addField() {
    patch({ fields: [...config.fields, { id: newActivityFieldId(), label: "", type: "TEXT", required: false }] });
  }

  function removeField(index: number) {
    patch({ fields: config.fields.filter((_, i) => i !== index) });
  }

  function moveField(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= config.fields.length) return;
    const fields = config.fields.slice();
    [fields[index], fields[target]] = [fields[target], fields[index]];
    patch({ fields });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(saveEndpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saveBody(config)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save this form.");
        return;
      }
      setSavedAt(Date.now());
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* ---- 1. OTP verification ---- */}
      <Section
        icon={ShieldCheck}
        title="Mobile Verification"
        description="Confirm the participant's mobile number by SMS OTP before their submission is accepted. Turn it off for a single-step form where the number is taken as typed."
        control={<Toggle checked={config.otpRequired} onChange={(v) => patch({ otpRequired: v })} />}
      />

      {/* ---- 2. Logo ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={config.logo.enabled}
            onChange={(e) => patch({ logo: { ...config.logo, enabled: e.target.checked } })}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
          />
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <Sparkle className="h-4 w-4 text-ink-500" /> Logo
            </span>
            <span className="mt-1 block text-xs text-ink-500">
              A mark shown above the form — your brand, the sponsor&apos;s, or the activation&apos;s.
            </span>
          </span>
        </label>

        {config.logo.enabled && (
          <div className="mt-4 sm:max-w-xs">
            <BackgroundSlot
              uploadEndpoint={uploadEndpoint}
              spec={LOGO_IMAGE_SPEC}
              url={config.logo.url}
              onChange={(url) => patch({ logo: { ...config.logo, url } })}
              fit="contain"
            />
          </div>
        )}
      </div>

      {/* ---- 3. Background image ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={config.background.enabled}
            onChange={(e) => patch({ background: { ...config.background, enabled: e.target.checked } })}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
          />
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <ImageIcon className="h-4 w-4 text-ink-500" /> Background Image
            </span>
            <span className="mt-1 block text-xs text-ink-500">
              Add artwork behind the form. Web and mobile are uploaded separately so neither gets cropped badly.
            </span>
          </span>
        </label>

        {config.background.enabled && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <BackgroundSlot
              uploadEndpoint={uploadEndpoint}
              spec={BACKGROUND_IMAGE_SPECS.web}
              url={config.background.webUrl}
              onChange={(url) => patch({ background: { ...config.background, webUrl: url } })}
            />
            <BackgroundSlot
              uploadEndpoint={uploadEndpoint}
              spec={BACKGROUND_IMAGE_SPECS.mobile}
              url={config.background.mobileUrl}
              onChange={(url) => patch({ background: { ...config.background, mobileUrl: url } })}
            />
          </div>
        )}
      </div>

      {/* ---- 4. Fields ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-ink-900">Form Fields</h3>
            <p className="mt-1 text-xs text-ink-500">
              What the form asks for. Mandatory fields show a red asterisk to participants and block submission
              until they&apos;re filled.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={addField}>
            <Plus className="h-3.5 w-3.5" /> Add Field
          </Button>
        </div>

        <div className="mt-4 space-y-2.5">
          {config.fields.length === 0 && (
            <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-6 text-center text-xs text-ink-500">
              No fields yet. Add one to start building the form.
            </p>
          )}

          {config.fields.map((field, index) => (
            <div key={field.id} className="rounded-xl border border-mist-200 p-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="hidden flex-col sm:flex">
                  <button
                    type="button"
                    onClick={() => moveField(index, -1)}
                    disabled={index === 0}
                    className="text-ink-500/60 hover:text-ink-800 disabled:opacity-30"
                    aria-label="Move field up"
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>
                </div>

                <Input
                  placeholder="Field name, e.g. Full Name"
                  value={field.label}
                  onChange={(e) => updateField(index, { label: e.target.value })}
                  className="flex-1"
                />

                <select
                  value={field.type}
                  onChange={(e) => updateField(index, { type: e.target.value as ActivityFieldType })}
                  className="h-10 rounded-lg border border-mist-200 bg-white px-3 text-sm text-ink-800 focus:border-ink-400 focus:outline-none sm:w-40"
                >
                  {ACTIVITY_FIELD_TYPES.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>

                <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium text-ink-600">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) => updateField(index, { required: e.target.checked })}
                    className="h-4 w-4 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
                  />
                  Mandatory
                </label>

                <button
                  type="button"
                  onClick={() => removeField(index)}
                  className="shrink-0 rounded-lg p-2 text-ink-500 hover:bg-danger/10 hover:text-danger"
                  aria-label="Remove field"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 pl-0 text-[11px] text-ink-500 sm:pl-7">
                {ACTIVITY_FIELD_TYPES.find((t) => t.key === field.type)?.hint}
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() => moveField(index, -1)}
                    className="ml-2 font-medium text-brand-600 hover:underline sm:hidden"
                  >
                    Move up
                  </button>
                )}
              </p>
            </div>
          ))}
        </div>

        {config.fields.length > 0 && <FormPreview config={config} />}
      </div>

      {/* ---- 5. Confirmation message ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
              <MessageSquare className="h-4 w-4 text-ink-500" /> Confirmation Message
            </h3>
            <p className="mt-1 max-w-xl text-xs text-ink-500">
              Shown to the participant once they submit the form. Leave it off to send them straight to a plain
              thank-you screen.
            </p>
          </div>
          <Toggle
            checked={config.confirmation.enabled}
            onChange={(v) => patch({ confirmation: { ...config.confirmation, enabled: v } })}
          />
        </div>

        {config.confirmation.enabled && (
          <textarea
            value={config.confirmation.message}
            onChange={(e) => patch({ confirmation: { ...config.confirmation, message: e.target.value } })}
            rows={3}
            placeholder="e.g. Thanks for signing up! Show this screen at the counter to collect your welcome kit."
            className="mt-4 w-full rounded-lg border border-mist-200 px-3.5 py-2.5 text-sm focus:border-ink-400 focus:outline-none"
          />
        )}
      </div>

      {/* ---- Save ---- */}
      <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl2 border border-mist-200 bg-white/95 p-4 backdrop-blur">
        {error && <p className="mr-auto text-xs text-danger">{error}</p>}
        {!error && savedAt && <p className="mr-auto text-xs text-success">Form saved.</p>}
        {!error && !savedAt && dirty && <p className="mr-auto text-xs text-ink-500">Unsaved changes.</p>}
        <Button onClick={save} loading={saving} disabled={!dirty}>
          <Save className="h-4 w-4" /> Save Form
        </Button>
      </div>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  description,
  control,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl2 border border-mist-200 bg-white p-5">
      <div>
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
          <Icon className="h-4 w-4 text-ink-500" /> {title}
        </h3>
        <p className="mt-1 max-w-xl text-xs text-ink-500">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

/** One background upload slot. The required size is stated on the slot
 *  itself, before the file picker opens — that's the whole point of
 *  splitting web and mobile rather than scaling one image to both. */
/** A single image upload slot (logo or background). Exported so the lucky
 *  draw admin (app/admin/.../draws/[id]) can reuse the exact same uploader
 *  for its own artwork. */
export function BackgroundSlot({
  uploadEndpoint,
  spec,
  url,
  onChange,
  fit = "cover",
}: {
  uploadEndpoint: string;
  spec: { kind: string; label: string; size: string; hint: string };
  url: string | null;
  onChange: (url: string | null) => void;
  /** A background fills its slot; a logo must never be cropped. */
  fit?: "cover" | "contain";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("kind", spec.kind);
      body.append("file", file);
      const res = await fetch(uploadEndpoint, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setError(data.error || "Upload failed.");
        return;
      }
      onChange(data.url);
    } catch {
      setError("Upload failed — check your connection.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-xl border border-mist-200 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold text-ink-900">{spec.label}</p>
        <p className="font-mono text-[11px] text-ink-500">{spec.size}</p>
      </div>
      <p className="mt-0.5 text-[11px] text-ink-500">{spec.hint}</p>

      {url ? (
        <div className="relative mt-3 overflow-hidden rounded-lg border border-mist-200">
          <Image
            src={url}
            alt={`${spec.label} background`}
            width={640}
            height={360}
            className={`h-32 w-full ${fit === "contain" ? "bg-mist-50 object-contain p-3" : "object-cover"}`}
            unoptimized
          />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute right-2 top-2 rounded-lg bg-ink-900/70 p-1.5 text-white hover:bg-ink-900"
            aria-label={`Remove ${spec.label} background`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="mt-3 flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-mist-300 text-xs text-ink-500 hover:border-mist-400 hover:bg-mist-50 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {uploading ? "Uploading…" : `Upload ${spec.label.toLowerCase()} image`}
        </button>
      )}

      {error && <p className="mt-2 text-[11px] text-danger">{error}</p>}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/jpg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
        }}
      />
    </div>
  );
}

/** What the participant will see — the asterisks are the point, so the
 *  organiser can check mandatory/optional at a glance without publishing. */
function FormPreview({ config }: { config: ActivityFormConfig }) {
  return (
    <div className="mt-5 rounded-xl bg-mist-50 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Participant Preview</p>
      <div className="mt-3 space-y-2.5">
        {config.otpRequired && (
          <div>
            <p className="text-xs font-medium text-ink-700">
              Mobile Number <span className="text-danger">*</span>
              <span className="ml-1.5 font-normal text-ink-500">(OTP verified)</span>
            </p>
            <div className="mt-1 h-9 rounded-lg border border-mist-200 bg-white" />
          </div>
        )}
        {config.fields.map((f) => (
          <div key={f.id}>
            <p className="text-xs font-medium text-ink-700">
              {f.label.trim() || <span className="text-ink-500/60">Untitled field</span>}
              {f.required && <span className="text-danger"> *</span>}
            </p>
            <div
              className={`mt-1 rounded-lg border border-mist-200 bg-white ${
                f.type === "IMAGE" ? "h-16 border-dashed" : "h-9"
              }`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export { EMPTY_ACTIVITY_FORM };
