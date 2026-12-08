"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Download, Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

type Ranking = {
  rank: number;
  participantName: string;
  mobile: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  submittedAt: string;
};

const VIEWS = [
  { key: "top10", label: "Top 10" },
  { key: "top50", label: "Top 50" },
  { key: "all", label: "Complete Leaderboard" },
] as const;

export function Leaderboard({ campaignId }: { campaignId: string }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("top10");
  const [rankings, setRankings] = useState<Ranking[] | null>(null);

  useEffect(() => {
    setRankings(null);
    fetch(`/api/campaigns/${campaignId}/rankings?view=${view}`)
      .then((r) => r.json())
      .then((d) => setRankings(d.rankings || []));
  }, [campaignId, view]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={cn(
                "rounded-xl px-4 py-2 text-sm font-medium transition-colors",
                view === v.key ? "bg-ink-900 text-white" : "bg-white text-ink-600 border border-mist-200 hover:bg-mist-50"
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <a href={`/api/campaigns/${campaignId}/rankings/export?format=xlsx&view=${view}`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
          <a href={`/api/campaigns/${campaignId}/rankings/export?format=csv&view=${view}`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200/70 bg-white">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-4 py-3 font-medium">Rank</th>
              <th className="px-4 py-3 font-medium">Participant</th>
              <th className="px-4 py-3 font-medium">Mobile</th>
              <th className="px-4 py-3 font-medium">Score</th>
              <th className="px-4 py-3 font-medium">Submission Time</th>
            </tr>
          </thead>
          <tbody>
            {!rankings ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-ink-500">Loading…</td>
              </tr>
            ) : rankings.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-ink-500">No submissions yet.</td>
              </tr>
            ) : (
              rankings.map((r) => (
                <tr key={r.rank} className="border-b border-mist-100 last:border-0 hover:bg-mist-50/70 transition-colors">
                  <td className="px-4 py-3.5">
                    <span
                      className={cn(
                        "inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
                        r.rank === 1 && "bg-gold-400/20 text-gold-600",
                        r.rank === 2 && "bg-mist-200 text-ink-700",
                        r.rank === 3 && "bg-brand-100 text-brand-700",
                        r.rank > 3 && "bg-mist-100 text-ink-500"
                      )}
                    >
                      {r.rank <= 3 ? <Trophy className="h-3.5 w-3.5" /> : r.rank}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 font-medium text-ink-900">{r.participantName}</td>
                  <td className="px-4 py-3.5 font-mono text-ink-600">{r.mobile}</td>
                  <td className="px-4 py-3.5 font-semibold text-ink-900">{r.score}/{r.totalQuestions}</td>
                  <td className="px-4 py-3.5 text-ink-600">{format(new Date(r.submittedAt), "dd MMM yyyy, HH:mm:ss")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
