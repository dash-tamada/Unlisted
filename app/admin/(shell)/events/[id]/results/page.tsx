"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ResultsTable } from "@/components/admin/ResultsTable";
import { Leaderboard } from "@/components/admin/Leaderboard";
import { cn } from "@/lib/cn";

export default function CampaignResultsPage() {
  const params = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<{
    name: string;
    status: string;
    code: string;
    type?: "QUIZ" | "SPIN_WHEEL";
  } | null>(null);
  const [tab, setTab] = useState<"results" | "leaderboard">("results");
  const isWheel = campaign?.type === "SPIN_WHEEL";

  useEffect(() => {
    fetch(`/api/campaigns/${params.id}`)
      .then((r) => r.json())
      .then((d) => setCampaign(d.campaign));
  }, [params.id]);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/events" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Events
        </Link>
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">
            {campaign?.name || "Event Results"}
          </h1>
          {campaign && <Badge tone={campaign.status === "LIVE" ? "live" : "draft"}>{campaign.status === "LIVE" ? "Live" : "Draft"}</Badge>}
        </div>
        <p className="mt-1 text-sm text-ink-500">Participant submissions, scores, and event rankings.</p>
      </div>

      {!isWheel && (
        <div className="flex gap-1 rounded-xl bg-mist-100 p-1 w-fit">
          {(["results", "leaderboard"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                tab === t ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
              )}
            >
              {t === "results" ? "All Results" : "Winner Rankings"}
            </button>
          ))}
        </div>
      )}

      {isWheel || tab === "results" ? (
        <ResultsTable campaignId={params.id} campaignType={campaign?.type} />
      ) : (
        <Leaderboard campaignId={params.id} />
      )}
    </div>
  );
}
