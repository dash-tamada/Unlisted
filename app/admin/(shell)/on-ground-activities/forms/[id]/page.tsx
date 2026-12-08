"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, SlidersHorizontal, Share2, Table2, Copy, Check, Download,
  ExternalLink, CalendarClock, AlertCircle, Gift,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { ActivityFormPanel } from "@/components/admin/ActivityFormPanel";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";
import type { ActivityFormField } from "@/lib/activity-form";

type FormDetail = {
  id: string;
  name: string;
  code: string;
  expiresAt: string | null;
  createdAt: string;
  submissionCount: number;
  config: unknown;
  configured: boolean;
  luckyDraw: { id: string; name: string; code: string; status: string; drawAt: string; drawnAt: string | null } | null;
};

type Submission = { id: string; mobile: string; otpVerified: boolean; values: Record<string, string>; createdAt: string };

const TABS = [
  { key: "build", label: "Build", icon: SlidersHorizontal },
  { key: "share", label: "Share", icon: Share2 },
  { key: "responses", label: "Responses", icon: Table2 },
] as const;

/** Turns a Date into the value an <input type="datetime-local"> wants,
 *  rendered in IST — the timezone every other date in this admin is shown
 *  in, so an organiser doesn't set an expiry in UTC by accident. */
function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const ist = new Date(d.getTime() + (330 + d.getTimezoneOffset()) * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${ist.getFullYear()}-${pad(ist.getMonth() + 1)}-${pad(ist.getDate())}T${pad(ist.getHours())}:${pad(ist.getMinutes())}`;
}

export default function RegistrationFormPage() {
  const params = useParams<{ id: string }>();
  const [form, setForm] = useState<FormDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("build");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/registration-forms/${params.id}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.form) {
        if (res.status === 404) setNotFound(true);
        else setLoadError(data?.error || "Could not load this form.");
        return;
      }
      setLoadError(null);
      setForm(data.form);
    } catch {
      setLoadError("Could not load this form — check your connection and try again.");
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- name + expiry ----
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaSaved, setMetaSaved] = useState(false);

  useEffect(() => {
    if (!form) return;
    setName(form.name);
    setExpiry(toLocalInputValue(form.expiresAt));
  }, [form]);

  const metaDirty = !!form && (name !== form.name || expiry !== toLocalInputValue(form.expiresAt));

  async function saveMeta() {
    setSavingMeta(true);
    setMetaError(null);
    try {
      const res = await fetch(`/api/admin/registration-forms/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // The input is IST wall-clock; +05:30 makes that explicit rather
        // than letting the server guess the browser's zone.
        body: JSON.stringify({ name, expiresAt: expiry ? `${expiry}:00+05:30` : null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMetaError(data.error || "Could not save.");
        return;
      }
      setMetaSaved(true);
      setTimeout(() => setMetaSaved(false), 1800);
      await load();
    } finally {
      setSavingMeta(false);
    }
  }

  // ---- share ----
  const [copied, setCopied] = useState(false);
  const publicUrl = form && typeof window !== "undefined" ? `${window.location.origin}/f/${form.code}` : "";

  // ---- responses ----
  const [submissions, setSubmissions] = useState<Submission[] | null>(null);
  const [fields, setFields] = useState<ActivityFormField[]>([]);

  useEffect(() => {
    if (tab !== "responses") return;
    fetch(`/api/admin/registration-forms/${params.id}/submissions`)
      .then((r) => r.json())
      .then((d) => {
        setSubmissions(d?.submissions || []);
        setFields(d?.fields || []);
      })
      .catch(() => setSubmissions([]));
  }, [tab, params.id]);

  const expired = useMemo(
    () => !!form?.expiresAt && new Date(form.expiresAt).getTime() <= Date.now(),
    [form]
  );

  if (notFound) return <div className="py-20 text-center text-sm text-ink-500">Form not found.</div>;
  if (loadError) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <button onClick={load} className="mt-4 rounded-lg border border-mist-200 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50">
          Try again
        </button>
      </div>
    );
  }
  if (!form) return <div className="py-20 text-center text-sm text-ink-500">Loading form…</div>;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/on-ground-activities" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to On Ground Activities
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">{form.name}</h1>
          <Badge tone={expired ? "danger" : "live"}>{expired ? "Closed" : "Open"}</Badge>
          <Badge tone="draft">{form.submissionCount} response{form.submissionCount === 1 ? "" : "s"}</Badge>
        </div>
        <p className="mt-1 font-mono text-xs text-ink-500">{form.code}</p>
      </div>

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                tab === t.key ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
              )}
            >
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "build" && (
        <div className="space-y-5">
          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
              <CalendarClock className="h-4 w-4 text-ink-500" /> Name &amp; Expiry
            </h3>
            <p className="mt-1 text-xs text-ink-500">
              The name is what participants see at the top of the form. After the expiry the link stops accepting
              responses and shows a closed screen — leave it blank to keep the form open indefinitely.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-ink-600">Form Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <label className="text-xs font-medium text-ink-600">Expires On (IST)</label>
                <input
                  type="datetime-local"
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 px-3.5 text-sm focus:border-ink-400 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-3">
              {metaError && <p className="mr-auto text-xs text-danger">{metaError}</p>}
              {metaSaved && <p className="mr-auto text-xs text-success">Saved.</p>}
              <Button size="sm" onClick={saveMeta} loading={savingMeta} disabled={!metaDirty}>
                Save
              </Button>
            </div>
          </div>

          {form.luckyDraw && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-mist-200 bg-white p-5">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                  <Gift className="h-4 w-4 text-ink-500" /> Lucky Draw
                </p>
                <p className="mt-1 text-xs text-ink-500">
                  Everyone who submits this form gets the draw link with their confirmation ·{" "}
                  {formatDateIST(form.luckyDraw.drawAt)} at {formatTimeIST(form.luckyDraw.drawAt)}
                </p>
              </div>
              <Link
                href={`/admin/on-ground-activities/draws/${form.luckyDraw.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
              >
                Manage Draw <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <ActivityFormPanel
            initialConfig={form.config}
            saveEndpoint={`/api/admin/registration-forms/${params.id}`}
            uploadEndpoint="/api/admin/activity-form/media"
            onSaved={load}
          />
        </div>
      )}

      {tab === "share" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_auto]">
          <div className="space-y-4">
            <div className="rounded-xl2 border border-mist-200 bg-white p-5">
              <h3 className="font-display text-sm font-semibold text-ink-900">Shareable Link</h3>
              <p className="mt-1 text-xs text-ink-500">
                Send this to participants, or put it behind the QR code. It opens the form directly — no login.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-mist-50 px-3.5 py-2.5 font-mono text-xs text-ink-700">
                  {publicUrl}
                </code>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(publicUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      /* clipboard blocked — the link is on screen to copy by hand */
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
              </div>
              {expired && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-danger">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  This form has expired — the link shows a closed screen until you extend the expiry.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl2 border border-mist-200 bg-white p-5 text-center lg:w-72">
            <h3 className="font-display text-sm font-semibold text-ink-900">QR Code</h3>
            <p className="mt-1 text-xs text-ink-500">Print it on a standee or table tent.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/admin/registration-forms/${params.id}/qrcode`}
              alt={`QR code for ${form.name}`}
              className="mx-auto mt-4 h-48 w-48 rounded-lg border border-mist-200"
            />
            <a
              href={`/api/admin/registration-forms/${params.id}/qrcode?download=1`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <Download className="h-3.5 w-3.5" /> Download PNG
            </a>
          </div>
        </div>
      )}

      {tab === "responses" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-500">
              Everyone who completed this form. Stored against the form itself, so it stays here even if the
              activity or event changes.
            </p>
            <div className="flex gap-2">
              <a
                href={`/api/admin/registration-forms/${params.id}/submissions?export=csv`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </a>
              <a
                href={`/api/admin/registration-forms/${params.id}/submissions?export=xlsx`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
              >
                <Download className="h-3.5 w-3.5" /> Excel
              </a>
            </div>
          </div>

          {!submissions ? (
            <div className="py-16 text-center text-sm text-ink-500">Loading responses…</div>
          ) : submissions.length === 0 ? (
            <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-16 text-center">
              <p className="text-sm text-ink-500">No responses yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-mist-200 bg-mist-50/60">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold text-ink-600">Submitted</th>
                    <th className="px-4 py-3 text-xs font-semibold text-ink-600">Mobile</th>
                    {fields.map((f) => (
                      <th key={f.id} className="px-4 py-3 text-xs font-semibold text-ink-600">
                        {f.label || "Untitled"}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((s, i) => (
                    <tr key={s.id} className={i > 0 ? "border-t border-mist-200" : ""}>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-500">
                        {formatDateIST(s.createdAt)} {formatTimeIST(s.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="font-mono text-xs text-ink-800">{s.mobile}</span>
                        {s.otpVerified && <span className="ml-1.5 text-[11px] text-success">verified</span>}
                      </td>
                      {fields.map((f) => {
                        const value = s.values?.[f.id] ?? "";
                        return (
                          <td key={f.id} className="px-4 py-3 text-xs text-ink-700">
                            {f.type === "IMAGE" && value ? (
                              <a href={value} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                                View image
                              </a>
                            ) : f.type === "LINK" && value ? (
                              <a href={value} target="_blank" rel="noreferrer" className="truncate text-brand-600 hover:underline">
                                {value}
                              </a>
                            ) : (
                              value || <span className="text-ink-500/50">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
