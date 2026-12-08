"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { format } from "date-fns";
import { UserRound, Phone, CheckCircle2, AlertCircle, Plus } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

type WalkIn = { id: string; fullName: string; mobile: string; createdAt: string };
type CustomFieldDef = { id: string; label: string; required: boolean };

export default function StaffWalkInPage() {
  const params = useParams<{ campaignId: string }>();
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [notes, setNotes] = useState("");
  const [customFieldDefs, setCustomFieldDefs] = useState<CustomFieldDef[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [recent, setRecent] = useState<WalkIn[] | null>(null);

  async function loadRecent() {
    const res = await fetch(`/api/staff/campaigns/${params.campaignId}/walkins`);
    if (!res.ok) return;
    const data = await res.json();
    setRecent(data.walkIns || []);
    setCustomFieldDefs(data.walkInCustomFields || []);
  }

  useEffect(() => {
    loadRecent();
  }, [params.campaignId]);

  function handleMobileChange(value: string) {
    setMobile(value.replace(/\D/g, "").slice(0, 10));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (fullName.trim().length < 2) {
      setError("Enter the attendee's full name.");
      return;
    }
    if (!/^\d{10}$/.test(mobile)) {
      setError("Enter exactly 10 digits, numbers only.");
      return;
    }
    for (const field of customFieldDefs) {
      if (field.required && !customValues[field.id]?.trim()) {
        setError(`${field.label} is required.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/staff/campaigns/${params.campaignId}/walkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, mobile, notes, customFields: customValues }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save this entry.");
        return;
      }
      setFullName("");
      setMobile("");
      setNotes("");
      setCustomValues({});
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
      await loadRecent();
    } catch {
      setError("Could not save this entry. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">Walk-in Desk</h1>
        <p className="mt-1 text-sm text-ink-500">Log attendees as they arrive at the desk.</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Full Name</label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Attendee's full name"
                autoComplete="name"
                className="w-full rounded-xl border border-mist-200 bg-white py-3 pl-10 pr-4 text-base text-ink-900 placeholder:text-ink-500/40 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Mobile Number</label>
            <div className="flex items-center gap-2">
              <span className="flex h-[48px] items-center rounded-xl border border-mist-200 bg-mist-50 px-3 text-base text-ink-600">
                +91
              </span>
              <div className="relative flex-1">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                <input
                  value={mobile}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  inputMode="numeric"
                  placeholder="9876543210"
                  className="w-full rounded-xl border border-mist-200 bg-white py-3 pl-10 pr-4 text-base tracking-wide text-ink-900 placeholder:text-ink-500/40 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                />
              </div>
            </div>
          </div>

          {customFieldDefs.map((field) => (
            <div key={field.id}>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">
                {field.label} {field.required && <span className="text-danger">*</span>}
              </label>
              <Input
                value={customValues[field.id] || ""}
                onChange={(e) => setCustomValues({ ...customValues, [field.id]: e.target.value })}
              />
            </div>
          ))}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Notes (optional)</label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any extra detail" />
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </div>
        )}
        {success && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-3 text-xs text-success">
            <CheckCircle2 className="h-3.5 w-3.5" /> Entry saved.
          </div>
        )}

        <Button type="submit" loading={submitting} className="mt-5 w-full justify-center">
          <Plus className="h-4 w-4" /> Add Entry
        </Button>
      </form>

      <div className="rounded-xl2 border border-mist-200 bg-white">
        <div className="border-b border-mist-200 px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-ink-900">Recently Added</h3>
        </div>
        <div className="divide-y divide-mist-100">
          {!recent || recent.length === 0 ? (
            <p className="px-5 py-6 text-center text-xs text-ink-500">
              {recent === null ? "Loading…" : "No entries yet."}
            </p>
          ) : (
            recent.slice(0, 10).map((w) => (
              <div key={w.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-ink-900">{w.fullName}</p>
                  <p className="text-xs text-ink-500">{w.mobile}</p>
                </div>
                <p className="text-xs text-ink-500">{format(new Date(w.createdAt), "HH:mm")}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
