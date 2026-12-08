"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Send, PlusCircle, Users, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

type BroadcastRow = {
  id: string;
  name: string;
  recipientCount: number;
  failedCount: number;
  costPaise: number | null;
  sentByName: string | null;
  status: string;
  createdAt: string;
  promotedCampaign: { id: string; name: string; code: string } | null;
};

function formatRupees(paise: number | null): string {
  return `₹${((paise || 0) / 100).toFixed(2)}`;
}

/** Admin/Event-Partner "Campaign" section — list of WhatsApp broadcasts run
 *  so far. Scoped server-side (app/api/admin/broadcasts GET): an Event
 *  Partner sees only their own organization's campaigns, a Super Admin sees
 *  every organization's. See prisma/schema.prisma's WhatsAppBroadcast doc
 *  comment for why this feature isn't modeled as another "Campaign"
 *  (Prisma) even though it's labeled "Campaign" here in the nav/UI. */
export default function BroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState<BroadcastRow[] | null>(null);
  const [totals, setTotals] = useState<{ sent: number; costPaise: number }>({ sent: 0, costPaise: 0 });
  const [error, setError] = useState<string | null>(null);

  // One-time (safely re-runnable) backfill so past ticket buyers — anyone
  // who paid before the auto-sync in lib/tickets.ts#finalizePaidOrder
  // existed — show up in the "Pick from existing / Master Data contacts"
  // search below on the Run Campaign screen. Super Admin only; the route
  // itself enforces that, this just surfaces its result/error.
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<string | null>(null);

  async function runBackfill() {
    setBackfilling(true);
    setBackfillResult(null);
    try {
      const res = await fetch("/api/admin/broadcasts/contacts/backfill-buyers", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBackfillResult(data?.error || "Sync failed.");
        return;
      }
      setBackfillResult(`Synced ${data.created} new contact${data.created === 1 ? "" : "s"} (${data.skipped} already up to date).`);
    } catch {
      setBackfillResult("Sync failed — check your connection and try again.");
    } finally {
      setBackfilling(false);
    }
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/broadcasts");
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Could not load campaigns.");
        setBroadcasts([]);
        return;
      }
      setError(null);
      setBroadcasts(data.broadcasts || []);
      setTotals(data.totals || { sent: 0, costPaise: 0 });
    } catch {
      setError("Could not load campaigns — check your connection and try again.");
      setBroadcasts([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">Campaign</h1>
          <p className="mt-1 text-sm text-ink-500">
            Run a WhatsApp broadcast to an uploaded or picked contact list, promoting one of your events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" loading={backfilling} onClick={runBackfill}>
            <RefreshCw className="h-3.5 w-3.5" /> Sync past ticket buyers
          </Button>
          <Link href="/admin/broadcasts/new">
            <Button>
              <PlusCircle className="h-4 w-4" /> Run Campaign
            </Button>
          </Link>
        </div>
      </div>

      {backfillResult && <p className="text-sm text-ink-600">{backfillResult}</p>}
      {error && <p className="text-sm text-danger">{error}</p>}

      {broadcasts === null ? (
        <p className="text-sm text-ink-500">Loading campaigns…</p>
      ) : broadcasts.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white px-6 py-14 text-center">
          <Send className="mx-auto h-8 w-8 text-ink-300" />
          <p className="mt-3 text-sm font-medium text-ink-700">No campaigns run yet</p>
          <p className="mt-1 text-sm text-ink-500">Upload a contact list, or pick contacts from past events, to send your first campaign.</p>
          <Link href="/admin/broadcasts/new" className="mt-4 inline-block">
            <Button size="sm">
              <PlusCircle className="h-3.5 w-3.5" /> Run Campaign
            </Button>
          </Link>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded-xl border border-mist-200 bg-white px-4 py-3 text-sm text-ink-700">
            <Users className="h-4 w-4 text-ink-400" />
            <span>
              <strong className="font-semibold text-ink-900">{totals.sent.toLocaleString("en-IN")}</strong> messages sent in total ·{" "}
              <strong className="font-semibold text-ink-900">{formatRupees(totals.costPaise)}</strong> total cost
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-mist-200 bg-mist-50 text-left text-xs font-medium uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Promotes</th>
                  <th className="px-4 py-3">Sent</th>
                  <th className="px-4 py-3">Cost</th>
                  <th className="px-4 py-3">By</th>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-mist-100">
                {broadcasts.map((b) => (
                  <tr key={b.id} className="hover:bg-mist-50/60">
                    <td className="px-4 py-3 font-medium text-ink-900">{b.name}</td>
                    <td className="px-4 py-3 text-ink-600">{b.promotedCampaign?.name || "—"}</td>
                    <td className="px-4 py-3 text-ink-600">
                      {b.recipientCount.toLocaleString("en-IN")}
                      {b.failedCount > 0 && <span className="ml-1.5 text-xs text-danger">({b.failedCount} failed)</span>}
                    </td>
                    <td className="px-4 py-3 text-ink-600">{formatRupees(b.costPaise)}</td>
                    <td className="px-4 py-3 text-ink-500">{b.sentByName || "—"}</td>
                    <td className="px-4 py-3 text-ink-500">{new Date(b.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/admin/broadcasts/${b.id}`} className="text-xs font-medium text-brand-600 hover:underline">
                        View results
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
