"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink, AlertCircle, Copy, Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Toggle";
import { CompetitionPanel } from "@/components/admin/CompetitionPanel";
import { activityCategoryLabel } from "@/lib/activity-categories";

// The per-event / per-activity On Ground Activity setup — the same panel,
// same campaign fields and same PATCH /api/campaigns/[id] endpoint that used
// to sit behind the event's "Competition" tab. A standalone activity (one
// that belongs to no event) renders the identical panel plus its own Go Live
// toggle and participant link, since it has no event page to get those from.
type ActivityDetail = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type: "QUIZ" | "SPIN_WHEEL" | null;
  competitionEnabled: boolean;
  standaloneActivity: boolean;
  activityCategory: string;
  venue: string | null;
  city: string | null;
  _count?: { participants: number; questions: number };
};

export default function OnGroundActivityDetailPage() {
  const params = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<ActivityDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [goLiveError, setGoLiveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/campaigns/${params.id}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.campaign) {
        if (res.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(data?.error || "Could not load this activity. Please try again.");
        }
        return;
      }
      setLoadError(null);
      setCampaign(data.campaign);
    } catch {
      setLoadError("Could not load this activity — check your connection and try again.");
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function patchCampaign(body: Record<string, unknown>) {
    const res = await fetch(`/api/campaigns/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Could not update this activity.");
    }
    await load();
  }

  async function handleGoLiveToggle(next: boolean) {
    setBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${params.id}/golive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goLive: next }),
      });
      const data = await res.json().catch(() => ({}));
      setGoLiveError(res.ok ? null : data.error || "Could not update Go Live status.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the link is on screen to copy by hand */
    }
  }

  if (notFound) {
    return <div className="py-20 text-center text-sm text-ink-500">Activity not found.</div>;
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <button
          onClick={load}
          className="mt-4 rounded-lg border border-mist-200 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!campaign) {
    return <div className="py-20 text-center text-sm text-ink-500">Loading activity…</div>;
  }

  const publicUrl =
    typeof window !== "undefined" ? `${window.location.origin}/campaign/${campaign.code}` : `/campaign/${campaign.code}`;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/on-ground-activities"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to On Ground Activities
        </Link>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">{campaign.name}</h1>
              <Badge tone={campaign.status === "LIVE" ? "live" : "draft"}>
                {campaign.status === "LIVE" ? "Live" : "Draft"}
              </Badge>
              <Badge tone="neutral">{activityCategoryLabel(campaign.activityCategory)}</Badge>
              {campaign.standaloneActivity && <Badge tone="draft">Standalone</Badge>}
            </div>
            <p className="mt-1 font-mono text-xs text-ink-500">
              {campaign.code}
              {campaign.venue ? ` · ${campaign.venue}` : ""}
              {campaign.city ? `, ${campaign.city}` : ""}
            </p>
          </div>

          {/* A standalone activity has no event page, so its own Go Live
              switch lives here — without it the activity could never be
              opened to participants. An event-attached activity keeps
              using the event's own Go Live control. */}
          {campaign.standaloneActivity ? (
            <div className="flex items-center gap-3 rounded-xl border border-mist-200 bg-white px-4 py-2.5">
              <span className="text-xs font-medium text-ink-600">Go Live</span>
              <Toggle checked={campaign.status === "LIVE"} onChange={handleGoLiveToggle} disabled={busy} />
            </div>
          ) : (
            <Link
              href={`/admin/events/${campaign.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Event
            </Link>
          )}
        </div>
        {goLiveError && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-danger">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {goLiveError}
          </p>
        )}
      </div>

      {campaign.standaloneActivity && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-mist-200 bg-white p-5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-900">Participant Link</p>
            <p className="mt-1 truncate font-mono text-xs text-ink-500">{publicUrl}</p>
          </div>
          <button
            onClick={() => copyLink(publicUrl)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy Link"}
          </button>
        </div>
      )}

      {/* Each activity category is configured by its own panel. Adding a
          category to lib/activity-categories.ts means adding its panel to
          this switch — everything else (tabs, create, search) is driven by
          the catalog and needs no change. */}
      {campaign.activityCategory === "COMPETITION" ? (
        <CompetitionPanel
          campaign={campaign}
          onToggle={(next) => patchCampaign({ competitionEnabled: next })}
          onTypeChosen={(type) => patchCampaign({ type })}
        />
      ) : (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-16 text-center text-sm text-ink-500">
          No setup screen exists for “{activityCategoryLabel(campaign.activityCategory)}” yet.
        </div>
      )}
    </div>
  );
}
