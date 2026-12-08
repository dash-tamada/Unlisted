"use client";

import { Fragment, useEffect, useState } from "react";
import { format } from "date-fns";
import { History, ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";

type AuditEntry = {
  id: string;
  actorId: string | null;
  actorType: "ADMIN" | "STAFF" | "SYSTEM";
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
};

const PAGE_SIZE = 25;

function humanizeAction(action: string): string {
  return action
    .split("_")
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(" ");
}

/** Read-only trail of the higher-stakes admin actions taken on this event
 *  (spec section 21) — phase/allocation changes, gate/staff/tracking-link
 *  create-update-delete, and system auto-advance events — each row backed
 *  by a real lib/audit.ts write, not a synthesized summary. */
export function AuditLogPanel({ campaignId }: { campaignId: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    setEntries(null);
    fetch(`/api/campaigns/${campaignId}/audit-log?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((r) => r.json())
      .then((d) => {
        setEntries(d.entries || []);
        setTotal(d.total || 0);
      })
      .catch(() => setEntries([]));
  }, [campaignId, page]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <History className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="font-display text-base font-semibold text-ink-900">Audit Log</h3>
            <p className="text-xs text-ink-500">Who changed what on this event, and when — phases, gates, staff, and tracking links.</p>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="py-3 pl-4 pr-3 font-medium">Time</th>
              <th className="px-3 py-3 font-medium">Actor</th>
              <th className="px-3 py-3 font-medium">Action</th>
              <th className="px-3 py-3 font-medium">Entity</th>
              <th className="py-3 pl-3 pr-4 text-right font-medium">Details</th>
            </tr>
          </thead>
          <tbody>
            {!entries || entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-ink-500">
                  {entries === null ? "Loading…" : "No audit history yet — actions on this event will show up here."}
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <Fragment key={e.id}>
                  <tr className="border-b border-mist-100 last:border-0">
                    <td className="py-3 pl-4 pr-3 text-ink-600">{format(new Date(e.createdAt), "dd MMM yyyy, HH:mm:ss")}</td>
                    <td className="px-3 py-3">
                      <span className="text-ink-800">{e.actorName || (e.actorType === "SYSTEM" ? "System" : "Unknown")}</span>
                      <span className="ml-1.5 rounded-full bg-mist-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-ink-500">{e.actorType}</span>
                    </td>
                    <td className="px-3 py-3 font-medium text-ink-900">{humanizeAction(e.action)}</td>
                    <td className="px-3 py-3 text-ink-600">
                      {e.entityType} <span className="font-mono text-[11px] text-ink-400">#{e.entityId.slice(-6)}</span>
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      {(e.beforeJson != null || e.afterJson != null) && (
                        <button
                          onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100"
                        >
                          {expanded === e.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                      )}
                    </td>
                  </tr>
                  {expanded === e.id && (
                    <tr className="border-b border-mist-100 bg-mist-50/60 last:border-0">
                      <td colSpan={5} className="px-4 py-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {e.beforeJson != null && (
                            <div>
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Before</p>
                              <pre className="overflow-x-auto rounded-lg bg-white p-2.5 text-[11px] text-ink-700">{JSON.stringify(e.beforeJson, null, 2)}</pre>
                            </div>
                          )}
                          {e.afterJson != null && (
                            <div>
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">After</p>
                              <pre className="overflow-x-auto rounded-lg bg-white p-2.5 text-[11px] text-ink-700">{JSON.stringify(e.afterJson, null, 2)}</pre>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-ink-500">
            Page {page} of {totalPages} — {total} entries
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
