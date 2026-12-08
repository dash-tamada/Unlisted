"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Search, Download, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

type Result = {
  id: string;
  participantName: string;
  mobile: string;
  score: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  percentage: number;
  rewardWon: string | null;
  submittedAt: string;
};

export function ResultsTable({
  campaignId,
  campaignType = "QUIZ",
}: {
  campaignId: string;
  campaignType?: "QUIZ" | "SPIN_WHEEL";
}) {
  const isWheel = campaignType === "SPIN_WHEEL";
  const [results, setResults] = useState<Result[] | null>(null);
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [sort, setSort] = useState("latest");
  const [scoreFilter, setScoreFilter] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showClearAll, setShowClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  async function load() {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (date) params.set("date", date);
    if (sort) params.set("sort", sort);
    if (scoreFilter) params.set("scoreFilter", scoreFilter);
    const res = await fetch(`/api/campaigns/${campaignId}/results?${params.toString()}`);
    const data = await res.json();
    setResults(data.results || []);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, date, sort, scoreFilter]);

  async function deleteResult(attemptId: string) {
    setDeletingId(attemptId);
    try {
      await fetch(`/api/campaigns/${campaignId}/results/${attemptId}`, { method: "DELETE" });
      setResults((prev) => (prev ? prev.filter((r) => r.id !== attemptId) : prev));
    } finally {
      setDeletingId(null);
    }
  }

  async function clearAllResults() {
    setClearingAll(true);
    try {
      await fetch(`/api/campaigns/${campaignId}/results`, { method: "DELETE" });
      setResults([]);
      setShowClearAll(false);
    } finally {
      setClearingAll(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/50" />
          <Input
            placeholder="Search name or mobile…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
          {!isWheel && (
            <select
              value={scoreFilter}
              onChange={(e) => setScoreFilter(e.target.value)}
              className="rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-sm text-ink-700"
            >
              <option value="">All Scores</option>
              <option value="highest">Highest Score</option>
              <option value="lowest">Lowest Score</option>
            </select>
          )}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-sm text-ink-700"
          >
            <option value="latest">Latest Submission</option>
            <option value="oldest">Oldest Submission</option>
            {!isWheel && <option value="highest">Highest Score</option>}
          </select>
          <a href={`/api/campaigns/${campaignId}/results/export?format=xlsx`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
          <a href={`/api/campaigns/${campaignId}/results/export?format=csv`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowClearAll(true)}
            disabled={!results || results.length === 0}
            className="text-danger hover:bg-danger/5"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear All
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200/70 bg-white">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-4 py-3 font-medium">Participant</th>
              <th className="px-4 py-3 font-medium">Mobile</th>
              {isWheel ? (
                <th className="px-4 py-3 font-medium">Reward Won</th>
              ) : (
                <>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Correct</th>
                  <th className="px-4 py-3 font-medium">Incorrect</th>
                  <th className="px-4 py-3 font-medium">Percentage</th>
                </>
              )}
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Time</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {!results ? (
              <tr>
                <td colSpan={isWheel ? 6 : 9} className="py-10 text-center text-ink-500">Loading…</td>
              </tr>
            ) : results.length === 0 ? (
              <tr>
                <td colSpan={isWheel ? 6 : 9} className="py-10 text-center text-ink-500">No submissions match your filters.</td>
              </tr>
            ) : (
              results.map((r) => (
                <tr key={r.id} className="border-b border-mist-100 last:border-0 hover:bg-mist-50/70 transition-colors">
                  <td className="px-4 py-3.5 font-medium text-ink-900">{r.participantName}</td>
                  <td className="px-4 py-3.5 font-mono text-ink-600">{r.mobile}</td>
                  {isWheel ? (
                    <td className="px-4 py-3.5 font-semibold text-ink-900">{r.rewardWon || "—"}</td>
                  ) : (
                    <>
                      <td className="px-4 py-3.5 font-semibold text-ink-900">{r.score}/{r.totalQuestions}</td>
                      <td className="px-4 py-3.5 text-success">{r.correctCount}</td>
                      <td className="px-4 py-3.5 text-danger">{r.incorrectCount}</td>
                      <td className="px-4 py-3.5 text-ink-600">{r.percentage.toFixed(1)}%</td>
                    </>
                  )}
                  <td className="px-4 py-3.5 text-ink-600">{format(new Date(r.submittedAt), "dd MMM yyyy")}</td>
                  <td className="px-4 py-3.5 text-ink-600">{format(new Date(r.submittedAt), "HH:mm:ss")}</td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      title="Delete this result"
                      onClick={() => deleteResult(r.id)}
                      disabled={deletingId === r.id}
                      className="rounded-md p-1.5 text-ink-500 transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal open={showClearAll} onClose={() => setShowClearAll(false)} title="Clear All Results">
        <p className="text-sm text-ink-600">
          This permanently deletes every participant and {isWheel ? "spin" : "quiz"} result for this event —
          useful for wiping test submissions before going live. This can&apos;t be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setShowClearAll(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={clearAllResults} loading={clearingAll}>
            Delete All Results
          </Button>
        </div>
      </Modal>
    </div>
  );
}
