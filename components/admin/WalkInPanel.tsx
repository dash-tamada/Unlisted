"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Download, ClipboardList, Save, Check, AlertCircle } from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { StatCard } from "@/components/ui/StatCard";
import { Button } from "@/components/ui/Button";
import { StaffAssignmentPanel } from "./StaffAssignmentPanel";
import { EventCustomFieldsEditor, EventCustomField } from "./EventCustomFieldsEditor";

type WalkIn = {
  id: string;
  fullName: string;
  mobile: string;
  notes: string | null;
  customFields: Record<string, string> | null;
  collectedByName: string | null;
  createdAt: string;
};

export function WalkInPanel({
  campaignId,
  enabled,
  walkInCustomFields,
  onToggle,
  onSaved,
}: {
  campaignId: string;
  enabled: boolean;
  walkInCustomFields: EventCustomField[] | null;
  onToggle: (next: boolean) => Promise<void> | void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [walkIns, setWalkIns] = useState<WalkIn[] | null>(null);
  const [customFields, setCustomFields] = useState<EventCustomField[]>(walkInCustomFields || []);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/campaigns/${campaignId}/walkins`);
    const data = await res.json();
    setWalkIns(data.walkIns || []);
  }

  useEffect(() => {
    if (enabled) load();
  }, [campaignId, enabled]);

  useEffect(() => {
    setCustomFields(walkInCustomFields || []);
  }, [walkInCustomFields]);

  async function handleToggle(next: boolean) {
    setBusy(true);
    try {
      await onToggle(next);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFields() {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walkInCustomFields: customFields.filter((f) => f.label.trim()) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save.");
        return;
      }
      setSaved(true);
      onSaved();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-xl2 border border-mist-200 bg-white p-5">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink-900">Walk-in Data Collection</h3>
          <p className="mt-1 max-w-xl text-xs text-ink-500">
            Lets assigned staff log attendees who show up in person at the desk — name and contact number, no OTP
            needed since staff is present and vouching for the entry.
          </p>
        </div>
        <Toggle checked={enabled} onChange={handleToggle} disabled={busy} />
      </div>

      {enabled && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard label="Walk-ins Collected" value={walkIns?.length ?? 0} icon={ClipboardList} accent="brand" />
            <StaffAssignmentPanel campaignId={campaignId} />
          </div>

          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="font-display text-sm font-semibold text-ink-900">Walk-in Form Setup</h4>
            <p className="mt-1 text-xs text-ink-500">
              Extra fields staff are asked to fill in at the desk, beyond the always-present Name and Mobile Number.
            </p>
            <div className="mt-4">
              <EventCustomFieldsEditor fields={customFields} onChange={setCustomFields} />
            </div>
            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
            <div className="mt-4 flex justify-end border-t border-mist-200 pt-4">
              <Button onClick={handleSaveFields} loading={saving} variant={saved ? "secondary" : "primary"} size="sm">
                {saved ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Saved
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" /> Save Form Setup
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="rounded-xl2 border border-mist-200 bg-white">
            <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
              <h4 className="font-display text-sm font-semibold text-ink-900">Recent Walk-ins</h4>
              <div className="flex gap-2">
                <a href={`/api/campaigns/${campaignId}/walkins/export?format=csv`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                </a>
                <a href={`/api/campaigns/${campaignId}/walkins/export?format=xlsx`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </a>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-3 py-3 font-medium">Mobile</th>
                    {customFields.filter((f) => f.label.trim()).map((f) => (
                      <th key={f.id} className="px-3 py-3 font-medium">{f.label}</th>
                    ))}
                    <th className="px-3 py-3 font-medium">Collected By</th>
                    <th className="px-3 py-3 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {!walkIns || walkIns.length === 0 ? (
                    <tr>
                      <td colSpan={4 + customFields.length} className="px-5 py-8 text-center text-xs text-ink-500">
                        {walkIns === null ? "Loading…" : "No walk-ins logged yet."}
                      </td>
                    </tr>
                  ) : (
                    walkIns.map((w) => (
                      <tr key={w.id} className="border-b border-mist-100 last:border-0">
                        <td className="px-5 py-3 font-medium text-ink-900">{w.fullName}</td>
                        <td className="px-3 py-3 text-ink-600">{w.mobile}</td>
                        {customFields.filter((f) => f.label.trim()).map((f) => (
                          <td key={f.id} className="px-3 py-3 text-ink-600">{w.customFields?.[f.id] || "—"}</td>
                        ))}
                        <td className="px-3 py-3 text-ink-600">{w.collectedByName || "—"}</td>
                        <td className="px-3 py-3 text-ink-600">{format(new Date(w.createdAt), "dd MMM, HH:mm")}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
