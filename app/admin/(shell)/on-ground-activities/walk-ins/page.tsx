"use client";

import { useCallback, useEffect, useState, type ComponentProps } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WalkInPanel } from "@/components/admin/WalkInPanel";

type EventOption = { id: string; name: string };
type WalkInFields = ComponentProps<typeof WalkInPanel>["walkInCustomFields"];
type CampaignWalkIn = { id: string; walkInEnabled: boolean; walkInCustomFields: WalkInFields };

/** Walk-ins moved out of the per-event editor to here, under On Ground
 *  Activities: pick any event and its walk-in desk (the same WalkInPanel)
 *  opens inline. The walk-in data itself is still stored per-event. */
export default function WalkInsPage() {
  const [events, setEvents] = useState<EventOption[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [campaign, setCampaign] = useState<CampaignWalkIn | null>(null);
  const [loadingCampaign, setLoadingCampaign] = useState(false);

  useEffect(() => {
    fetch("/api/campaigns")
      .then((r) => r.json())
      .then((d) =>
        setEvents(((d?.campaigns as { id: string; name: string }[]) || []).map((c) => ({ id: c.id, name: c.name })))
      )
      .catch(() => setEvents([]));
  }, []);

  const loadCampaign = useCallback(async (id: string) => {
    if (!id) {
      setCampaign(null);
      return;
    }
    setLoadingCampaign(true);
    try {
      const res = await fetch(`/api/campaigns/${id}`);
      const d = await res.json().catch(() => null);
      if (d?.campaign) {
        setCampaign({
          id: d.campaign.id,
          walkInEnabled: !!d.campaign.walkInEnabled,
          walkInCustomFields: d.campaign.walkInCustomFields ?? null,
        });
      }
    } finally {
      setLoadingCampaign(false);
    }
  }, []);

  useEffect(() => {
    loadCampaign(selectedId);
  }, [selectedId, loadCampaign]);

  async function toggle(next: boolean) {
    if (!campaign) return;
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walkInEnabled: next }),
    });
    await loadCampaign(campaign.id);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/on-ground-activities"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to On Ground Activities
        </Link>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Walk-ins</h1>
        <p className="mt-1 text-sm text-ink-500">
          Collect walk-in visitor details for any event. Pick an event to open its walk-in desk.
        </p>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Event</label>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
        >
          <option value="">{events === null ? "Loading events…" : "Select an event…"}</option>
          {(events || []).map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </div>

      {loadingCampaign && <p className="text-sm text-ink-500">Loading…</p>}
      {campaign && !loadingCampaign && (
        <WalkInPanel
          campaignId={campaign.id}
          enabled={campaign.walkInEnabled}
          walkInCustomFields={campaign.walkInCustomFields}
          onToggle={toggle}
          onSaved={() => loadCampaign(campaign.id)}
        />
      )}
    </div>
  );
}
