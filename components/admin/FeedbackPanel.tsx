"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  Plus,
  Trash2,
  Save,
  Check,
  AlertCircle,
  Send,
  Download,
  MessageSquare,
  ClipboardList,
  Loader2,
  Star,
} from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { cn } from "@/lib/cn";

type FieldType = "TEXT" | "RATING" | "SINGLE_CHOICE" | "MULTI_CHOICE";
type FieldDraft = { id: string; type: FieldType; label: string; required: boolean; options: string[] };

const FIELD_TYPE_OPTIONS: { key: FieldType; label: string }[] = [
  { key: "TEXT", label: "Short Answer" },
  { key: "RATING", label: "Rating (1–5)" },
  { key: "SINGLE_CHOICE", label: "Multiple Choice (pick one)" },
  { key: "MULTI_CHOICE", label: "Checkboxes (pick any)" },
];

function newFieldId() {
  return `ff_${Math.random().toString(36).slice(2, 9)}`;
}

type FormState = {
  title: string;
  description: string;
  requireOtp: boolean;
  isOpen: boolean;
  fields: FieldDraft[];
  lastSentAt: string | null;
  responseCount: number;
};

const EMPTY_FORM: FormState = {
  title: "Event Feedback",
  description: "",
  requireOtp: false,
  isOpen: true,
  fields: [],
  lastSentAt: null,
  responseCount: 0,
};

type ResponseRow = { id: string; mobile: string; otpVerified: boolean; answers: Record<string, string | string[]>; createdAt: string };
type CustomMessageRow = {
  id: string;
  body: string;
  recipientCount: number;
  failedCount: number;
  sentByName: string | null;
  createdAt: string;
  // Null for a message sent before cost tracking existed — see
  // lib/whatsapp-billing.ts's own comment for why category is a manually-
  // set fact rather than something read off Pinnacle/Meta automatically.
  category: "UTILITY" | "MARKETING" | null;
  costPaise: number | null;
};
// The Feedback Form tab's equivalent of CustomMessageRow — no `body` (the
// invite text is fixed, only the link varies), category is effectively
// always "UTILITY" in practice. See EventFeedbackInviteSend in schema.prisma.
type FeedbackInviteRow = {
  id: string;
  recipientCount: number;
  failedCount: number;
  sentByName: string | null;
  createdAt: string;
  category: "UTILITY" | "MARKETING" | null;
  costPaise: number | null;
};
type SendTotals = { sent: number; costPaise: number };

/** ₹ display for a paise amount, shared by both send-history tables below. */
function formatRupees(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

// Kept in sync with lib/event-feedback.ts#CUSTOM_MESSAGE_MAX_LENGTH — under
// Meta's real 1,024-char body limit, since the template wraps this text as
// "Hi {buyer name}, {this message}\n\n- {organiser name}", not the raw text alone.
const CUSTOM_MESSAGE_MAX_LENGTH = 900;

export function FeedbackPanel({ campaignId }: { campaignId: string }) {
  const [subTab, setSubTab] = useState<"form" | "message">("form");

  return (
    <div className="space-y-5">
      <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
        <button
          onClick={() => setSubTab("form")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
            subTab === "form" ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
          )}
        >
          <ClipboardList className="h-3.5 w-3.5" /> Feedback Form
        </button>
        <button
          onClick={() => setSubTab("message")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
            subTab === "message" ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
          )}
        >
          <MessageSquare className="h-3.5 w-3.5" /> Custom Message
        </button>
      </div>

      {subTab === "form" ? <FeedbackFormEditor campaignId={campaignId} /> : <CustomMessageComposer campaignId={campaignId} />}
    </div>
  );
}

function FeedbackFormEditor({ campaignId }: { campaignId: string }) {
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<{ sent: number; failed: number; total: number } | null>(null);

  const [responses, setResponses] = useState<ResponseRow[] | null>(null);
  const [responseFields, setResponseFields] = useState<FieldDraft[]>([]);

  const [inviteLog, setInviteLog] = useState<FeedbackInviteRow[] | null>(null);
  const [inviteTotals, setInviteTotals] = useState<SendTotals>({ sent: 0, costPaise: 0 });

  async function loadInviteLog() {
    const res = await fetch(`/api/campaigns/${campaignId}/feedback-form/send`);
    const data = await res.json();
    setInviteLog(data.sends || []);
    setInviteTotals(data.totals || { sent: 0, costPaise: 0 });
  }

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/feedback-form`);
      const data = await res.json();
      if (data.form) {
        setForm({
          title: data.form.title,
          description: data.form.description || "",
          requireOtp: data.form.requireOtp,
          isOpen: data.form.isOpen,
          fields: (data.form.fields as FieldDraft[]).map((f) => ({ ...f, options: f.options || [] })),
          lastSentAt: data.form.lastSentAt,
          responseCount: data.form.responseCount,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadResponses() {
    const res = await fetch(`/api/campaigns/${campaignId}/feedback-form/responses`);
    const data = await res.json();
    setResponseFields((data.fields as FieldDraft[]) || []);
    setResponses(data.responses || []);
  }

  useEffect(() => {
    load();
    loadInviteLog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  useEffect(() => {
    if (form.responseCount > 0) loadResponses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.responseCount]);

  function updateField(index: number, patch: Partial<FieldDraft>) {
    setForm((f) => {
      const fields = f.fields.slice();
      fields[index] = { ...fields[index], ...patch };
      return { ...f, fields };
    });
  }

  function removeField(index: number) {
    setForm((f) => ({ ...f, fields: f.fields.filter((_, i) => i !== index) }));
  }

  function addField(type: FieldType) {
    setForm((f) => ({
      ...f,
      fields: [...f.fields, { id: newFieldId(), type, label: "", required: false, options: type === "SINGLE_CHOICE" || type === "MULTI_CHOICE" ? ["", ""] : [] }],
    }));
  }

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/feedback-form`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          requireOtp: form.requireOtp,
          isOpen: form.isOpen,
          fields: form.fields.map((f) => ({
            id: f.id,
            type: f.type,
            label: f.label,
            required: f.required,
            options: f.type === "SINGLE_CHOICE" || f.type === "MULTI_CHOICE" ? f.options.filter((o) => o.trim()) : undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save.");
        return;
      }
      setSaved(true);
      await load();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSend() {
    setSendError(null);
    setSendResult(null);
    setSending(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/feedback-form/send`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setSendError(data.error || "Could not send the feedback form.");
        return;
      }
      setSendResult({ sent: data.sent, failed: data.failed, total: data.total });
      await load();
      await loadInviteLog();
    } finally {
      setSending(false);
    }
  }

  if (loading) return <p className="py-8 text-center text-sm text-ink-500">Loading…</p>;

  const canSave = form.title.trim() && form.fields.length > 0 && form.fields.every((f) => f.label.trim());

  return (
    <div className="space-y-5">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="font-display text-sm font-semibold text-ink-900">Event Feedback Form</h3>
        <p className="mt-1 max-w-xl text-xs text-ink-500">
          Build a custom form and send it to everyone holding a paid ticket for this event, over WhatsApp. One form per
          event — saving again updates the existing form rather than creating a new one.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Form Title</label>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Event Feedback" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Description (optional)</label>
            <Input
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Shown under the title on the public form"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-1 items-center justify-between rounded-lg border border-mist-200 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-ink-800">Require OTP Verification</p>
              <p className="text-[11px] text-ink-500">Confirm the responder's mobile number by WhatsApp code before they can submit.</p>
            </div>
            <Toggle checked={form.requireOtp} onChange={(v) => setForm((f) => ({ ...f, requireOtp: v }))} />
          </div>
          <div className="flex flex-1 items-center justify-between rounded-lg border border-mist-200 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-ink-800">Accepting Responses</p>
              <p className="text-[11px] text-ink-500">Turn off to stop new submissions without losing the form or its responses.</p>
            </div>
            <Toggle checked={form.isOpen} onChange={(v) => setForm((f) => ({ ...f, isOpen: v }))} />
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <p className="text-xs font-medium text-ink-600">Questions</p>
          {form.fields.length === 0 && (
            <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-3 text-xs text-ink-500">
              No questions yet — add one below.
            </p>
          )}
          {form.fields.map((field, index) => (
            <div key={field.id} className="rounded-lg border border-mist-200 p-3">
              <div className="flex items-start gap-2">
                <Input
                  value={field.label}
                  onChange={(e) => updateField(index, { label: e.target.value })}
                  placeholder="Question, e.g. How was the venue?"
                  className="min-w-0 flex-1"
                />
                <select
                  value={field.type}
                  onChange={(e) => {
                    const type = e.target.value as FieldType;
                    updateField(index, { type, options: type === "SINGLE_CHOICE" || type === "MULTI_CHOICE" ? (field.options.length ? field.options : ["", ""]) : field.options });
                  }}
                  className="shrink-0 rounded-lg border border-mist-200 bg-white px-2.5 py-2 text-xs text-ink-700 focus:border-brand-400 focus:outline-none"
                >
                  {FIELD_TYPE_OPTIONS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-xs text-ink-600">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) => updateField(index, { required: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
                  />
                  Required
                </label>
                <button
                  type="button"
                  onClick={() => removeField(index)}
                  title="Remove"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {(field.type === "SINGLE_CHOICE" || field.type === "MULTI_CHOICE") && (
                <div className="mt-2.5 space-y-1.5 pl-1">
                  {field.options.map((opt, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <Input
                        value={opt}
                        onChange={(e) => {
                          const options = field.options.slice();
                          options[oi] = e.target.value;
                          updateField(index, { options });
                        }}
                        placeholder={`Option ${oi + 1}`}
                        className="min-w-0 flex-1"
                      />
                      {field.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => updateField(index, { options: field.options.filter((_, i) => i !== oi) })}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-400 hover:bg-danger/10 hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => updateField(index, { options: [...field.options, ""] })}
                    className="text-xs font-medium text-brand-600 hover:text-brand-700"
                  >
                    + Add option
                  </button>
                </div>
              )}
            </div>
          ))}

          <div className="flex flex-wrap gap-1.5 pt-1">
            {FIELD_TYPE_OPTIONS.map((t) => (
              <Button key={t.key} type="button" variant="secondary" size="sm" onClick={() => addField(t.key)}>
                <Plus className="h-3.5 w-3.5" /> {t.label}
              </Button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end border-t border-mist-200 pt-4">
          <Button onClick={handleSave} loading={saving} disabled={!canSave} variant={saved ? "secondary" : "primary"} size="sm">
            {saved ? (
              <>
                <Check className="h-3.5 w-3.5" /> Saved
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" /> Save Form
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="Responses Collected" value={form.responseCount} icon={ClipboardList} accent="brand" />
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <p className="text-xs font-medium text-ink-800">Send to Ticket Purchasers</p>
          <p className="mt-1 text-[11px] text-ink-500">
            {form.lastSentAt ? `Last sent ${format(new Date(form.lastSentAt), "dd MMM yyyy, HH:mm")}.` : "Not sent yet."}
          </p>
          <Button
            onClick={handleSend}
            loading={sending}
            disabled={form.responseCount === 0 && form.fields.length === 0}
            size="sm"
            className="mt-3"
          >
            <Send className="h-3.5 w-3.5" /> Send Feedback Form
          </Button>
          {sendError && <p className="mt-2 text-xs text-danger">{sendError}</p>}
          {sendResult && (
            <p className="mt-2 text-xs text-ink-600">
              Sent to {sendResult.sent} of {sendResult.total} ticket purchasers{sendResult.failed > 0 ? ` (${sendResult.failed} failed)` : ""}.
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-5 py-4">
          <h4 className="font-display text-sm font-semibold text-ink-900">Sent Invites</h4>
          <p className="text-xs text-ink-500">
            {inviteTotals.sent} sent in total · {formatRupees(inviteTotals.costPaise)} total cost
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-medium">Recipients</th>
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 font-medium">Cost</th>
                <th className="px-3 py-3 font-medium">Sent By</th>
                <th className="px-3 py-3 font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {!inviteLog || inviteLog.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-xs text-ink-500">
                    {inviteLog === null ? "Loading…" : "No invites sent yet."}
                  </td>
                </tr>
              ) : (
                inviteLog.map((s) => (
                  <tr key={s.id} className="border-b border-mist-100 last:border-0">
                    <td className="px-5 py-3 font-medium text-ink-900">
                      {s.recipientCount}
                      {s.failedCount > 0 ? ` (${s.failedCount} failed)` : ""}
                    </td>
                    <td className="px-3 py-3 text-ink-600">
                      {s.category === "UTILITY" ? (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-600">Utility</span>
                      ) : s.category === "MARKETING" ? (
                        <span className="rounded-full bg-gold-400/15 px-2 py-0.5 text-[11px] font-medium text-gold-600">Marketing</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3 text-ink-600">{s.costPaise != null ? formatRupees(s.costPaise) : "—"}</td>
                    <td className="px-3 py-3 text-ink-600">{s.sentByName || "—"}</td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(s.createdAt), "dd MMM, HH:mm")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white">
        <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
          <h4 className="font-display text-sm font-semibold text-ink-900">Responses</h4>
          <div className="flex gap-2">
            <a href={`/api/campaigns/${campaignId}/feedback-form/responses/export?format=csv`}>
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            </a>
            <a href={`/api/campaigns/${campaignId}/feedback-form/responses/export?format=xlsx`}>
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" /> Excel
              </Button>
            </a>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-medium">Mobile</th>
                <th className="px-3 py-3 font-medium">Verified</th>
                {responseFields.map((f) => (
                  <th key={f.id} className="px-3 py-3 font-medium">
                    {f.label}
                  </th>
                ))}
                <th className="px-3 py-3 font-medium">Submitted</th>
              </tr>
            </thead>
            <tbody>
              {!responses || responses.length === 0 ? (
                <tr>
                  <td colSpan={3 + responseFields.length} className="px-5 py-8 text-center text-xs text-ink-500">
                    {form.responseCount === 0 ? "No responses yet." : "Loading…"}
                  </td>
                </tr>
              ) : (
                responses.map((r) => (
                  <tr key={r.id} className="border-b border-mist-100 last:border-0">
                    <td className="px-5 py-3 font-medium text-ink-900">{r.mobile}</td>
                    <td className="px-3 py-3 text-ink-600">{r.otpVerified ? "Yes" : "No"}</td>
                    {responseFields.map((f) => {
                      const v = r.answers?.[f.id];
                      if (f.type === "RATING") {
                        const n = Number(v || 0);
                        return (
                          <td key={f.id} className="px-3 py-3 text-ink-600">
                            {n > 0 ? (
                              <span className="inline-flex items-center gap-0.5">
                                {n} <Star className="h-3 w-3 fill-gold-400 text-gold-400" />
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      }
                      return (
                        <td key={f.id} className="max-w-[240px] truncate px-3 py-3 text-ink-600" title={Array.isArray(v) ? v.join(", ") : v || ""}>
                          {Array.isArray(v) ? v.join(", ") || "—" : v || "—"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-ink-600">{format(new Date(r.createdAt), "dd MMM, HH:mm")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CustomMessageComposer({ campaignId }: { campaignId: string }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ sent: number; failed: number; total: number } | null>(null);
  const [log, setLog] = useState<CustomMessageRow[] | null>(null);
  const [totals, setTotals] = useState<SendTotals>({ sent: 0, costPaise: 0 });

  async function loadLog() {
    const res = await fetch(`/api/campaigns/${campaignId}/messages`);
    const data = await res.json();
    setLog(data.messages || []);
    setTotals(data.totals || { sent: 0, costPaise: 0 });
  }

  useEffect(() => {
    loadLog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function handleSend() {
    setError(null);
    setResult(null);
    setSending(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send the message.");
        return;
      }
      setResult({ sent: data.sent, failed: data.failed, total: data.total });
      setBody("");
      await loadLog();
    } finally {
      setSending(false);
    }
  }

  const remaining = CUSTOM_MESSAGE_MAX_LENGTH - body.length;

  return (
    <div className="space-y-5">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="font-display text-sm font-semibold text-ink-900">Custom Message</h3>
        <p className="mt-1 max-w-xl text-xs text-ink-500">
          Send a one-off WhatsApp message to everyone holding a paid ticket for this event — a schedule change, a
          reminder, anything that doesn't need its own template.
        </p>
        <p className="mt-1 max-w-xl text-xs text-ink-500">
          Every recipient sees the event name as a heading, "Hi [their name]," before your message, and a sign-off
          naming the organiser — just write the message itself below.
        </p>

        <div className="mt-4">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, CUSTOM_MESSAGE_MAX_LENGTH))}
            rows={5}
            placeholder="Write your message…"
            className="w-full rounded-xl border border-mist-200 bg-mist-50 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30"
          />
          <p className={cn("mt-1 text-right text-[11px]", remaining < 50 ? "text-danger" : "text-ink-500")}>
            {body.length} / {CUSTOM_MESSAGE_MAX_LENGTH}
          </p>
        </div>

        {error && (
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
        {result && (
          <p className="mt-2 text-xs text-ink-600">
            Sent to {result.sent} of {result.total} ticket purchasers{result.failed > 0 ? ` (${result.failed} failed)` : ""}.
          </p>
        )}

        <div className="mt-4 flex justify-end border-t border-mist-200 pt-4">
          <Button onClick={handleSend} loading={sending} disabled={!body.trim()} size="sm">
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Send Message
          </Button>
        </div>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-5 py-4">
          <h4 className="font-display text-sm font-semibold text-ink-900">Sent Messages</h4>
          <p className="text-xs text-ink-500">
            {totals.sent} sent in total · {formatRupees(totals.costPaise)} total cost
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-medium">Message</th>
                <th className="px-3 py-3 font-medium">Recipients</th>
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 font-medium">Cost</th>
                <th className="px-3 py-3 font-medium">Sent By</th>
                <th className="px-3 py-3 font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {!log || log.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-ink-500">
                    {log === null ? "Loading…" : "No messages sent yet."}
                  </td>
                </tr>
              ) : (
                log.map((m) => (
                  <tr key={m.id} className="border-b border-mist-100 last:border-0">
                    <td className="max-w-[360px] truncate px-5 py-3 text-ink-900" title={m.body}>
                      {m.body}
                    </td>
                    <td className="px-3 py-3 text-ink-600">
                      {m.recipientCount}
                      {m.failedCount > 0 ? ` (${m.failedCount} failed)` : ""}
                    </td>
                    <td className="px-3 py-3 text-ink-600">
                      {m.category === "UTILITY" ? (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-600">Utility</span>
                      ) : m.category === "MARKETING" ? (
                        <span className="rounded-full bg-gold-400/15 px-2 py-0.5 text-[11px] font-medium text-gold-600">Marketing</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3 text-ink-600">{m.costPaise != null ? formatRupees(m.costPaise) : "—"}</td>
                    <td className="px-3 py-3 text-ink-600">{m.sentByName || "—"}</td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(m.createdAt), "dd MMM, HH:mm")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
