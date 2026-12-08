"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

type ApprovalEvent = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  organizationId: string | null;
  organizationName: string | null;
  approvalStatus: string;
  approvalRemarks: string | null;
  submittedAt: string | null;
  venue: string | null;
  city: string | null;
  startDate: string | null;
};

const APPROVAL_BADGE_TONE: Record<string, "live" | "draft" | "gold" | "danger"> = {
  NOT_SUBMITTED: "draft",
  PENDING_APPROVAL: "gold",
  CHANGES_REQUESTED: "gold",
  APPROVED: "live",
  REJECTED: "danger",
  PENDING_REAPPROVAL: "gold",
};

const APPROVAL_LABEL: Record<string, string> = {
  NOT_SUBMITTED: "Not Submitted",
  PENDING_APPROVAL: "Pending Approval",
  CHANGES_REQUESTED: "Changes Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PENDING_REAPPROVAL: "Pending Reapproval",
};

const FILTERS = [
  { key: "PENDING", label: "Needs Review" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
  { key: "ALL", label: "All Partner Events" },
] as const;

export default function EventApprovalsPage() {
  const [events, setEvents] = useState<ApprovalEvent[] | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("PENDING");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/campaigns");
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Could not load events.");
        setEvents([]);
        return;
      }
      setError(null);
      // Only org-owned campaigns go through approval at all — a
      // platform-owned campaign has no organizationId and is filtered out
      // of this list entirely, rather than showing as "Not Submitted".
      setEvents((data?.campaigns || []).filter((c: ApprovalEvent) => !!c.organizationId));
    } catch {
      setError("Could not load events — check your connection and try again.");
      setEvents([]);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!events) return [];
    switch (filter) {
      case "PENDING":
        return events.filter((e) => e.approvalStatus === "PENDING_APPROVAL" || e.approvalStatus === "PENDING_REAPPROVAL");
      case "APPROVED":
        return events.filter((e) => e.approvalStatus === "APPROVED");
      case "REJECTED":
        return events.filter((e) => e.approvalStatus === "REJECTED");
      default:
        return events;
    }
  }, [events, filter]);

  const pendingCount = useMemo(
    () => (events || []).filter((e) => e.approvalStatus === "PENDING_APPROVAL" || e.approvalStatus === "PENDING_REAPPROVAL").length,
    [events]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Event Approvals</h1>
        <p className="mt-1 text-sm text-ink-500">
          Review events submitted by Event Partners before they can go live.
          {pendingCount > 0 && <span className="ml-1 font-medium text-ink-700">{pendingCount} waiting on your review.</span>}
        </p>
      </div>

      <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === f.key ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {events === null ? (
        <p className="py-16 text-center text-sm text-ink-500">Loading events…</p>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-mist-300 py-16 text-center">
          <ClipboardCheck className="h-6 w-6 text-ink-300" />
          <p className="text-sm text-ink-500">Nothing to show here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-mist-200 bg-white">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs font-medium uppercase tracking-wide text-ink-400">
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Event Date</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-100">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-mist-50/60">
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-ink-900">{e.name}</p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {e.venue || e.city ? [e.venue, e.city].filter(Boolean).join(", ") : e.code}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-ink-600">{e.organizationName || "—"}</td>
                  <td className="px-4 py-3.5 text-ink-600">
                    {e.startDate ? new Date(e.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                  </td>
                  <td className="px-4 py-3.5 text-ink-600">
                    {e.submittedAt ? new Date(e.submittedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={APPROVAL_BADGE_TONE[e.approvalStatus] ?? "draft"}>{APPROVAL_LABEL[e.approvalStatus] ?? e.approvalStatus}</Badge>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Link href={`/admin/events/${e.id}`} className="text-xs font-medium text-brand-600 hover:text-brand-700">
                      Review Event
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
