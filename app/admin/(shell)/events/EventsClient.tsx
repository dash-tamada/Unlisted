"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, PlusCircle } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampaignCard, CampaignSummary } from "@/components/admin/CampaignCard";
import { FotoowlSyncButton } from "@/components/admin/FotoowlSyncButton";

// Initial campaigns are fetched on the server (see page.tsx) and passed in, so
// the list is in the initial HTML — no client fetch on mount. organizationId
// (a platform admin narrowing to one partner via ?organizationId=) also comes
// from the server. load() still re-fetches after a mutation.
export function EventsClient({
  initialCampaigns,
  organizationId,
  canSyncFotoowl = false,
}: {
  initialCampaigns: CampaignSummary[];
  organizationId: string | null;
  canSyncFotoowl?: boolean;
}) {
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(initialCampaigns);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "LIVE" | "DRAFT">("ALL");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Set when a hard delete is refused because the event has financial
  // records (GO-03) — the modal then offers Archive (soft delete) instead.
  const [deleteBlocked, setDeleteBlocked] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);

  async function load() {
    try {
      const res = await fetch(organizationId ? `/api/campaigns?organizationId=${encodeURIComponent(organizationId)}` : "/api/campaigns");
      // Parse defensively — an unhandled 500 can come back as a non-JSON
      // error page, which would otherwise throw here and leave the page
      // stuck on "Loading campaigns…" forever.
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Could not load events.");
        setCampaigns([]);
        return;
      }
      setError(null);
      setCampaigns(data?.campaigns || []);
    } catch {
      setError("Could not load events — check your connection and try again.");
      setCampaigns([]);
    }
  }

  const filtered = useMemo(() => {
    if (!campaigns) return [];
    return campaigns.filter((c) => {
      const matchesQuery = c.name.toLowerCase().includes(query.toLowerCase());
      const matchesStatus = statusFilter === "ALL" || c.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [campaigns, query, statusFilter]);

  async function handleGoLiveChange(id: string, live: boolean) {
    setError(null);
    const res = await fetch(`/api/campaigns/${id}/golive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goLive: live }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not update event status.");
      return;
    }
    await load();
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setError(null);
    const id = pendingDelete;
    let ok = false;
    try {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      if (res.ok) {
        ok = true;
      } else {
        const data = await res.json().catch(() => ({}));
        // GO-03: the event has paid/refunded bookings and can't be hard
        // deleted. Keep the dialog open and offer Archive instead of just
        // showing an error the admin can't act on.
        if (res.status === 409 && data.canSoftDelete) {
          setDeleteBlocked(id);
          setPendingDelete(null);
          setError(data.error || null);
          return;
        }
        // Previously the result was ignored, so a failed delete looked like
        // nothing happened. Show the server's reason.
        setError(data.error || `Could not delete this event (HTTP ${res.status}).`);
      }
    } catch {
      setError("Could not delete this event — check your connection and try again.");
    }
    setPendingDelete(null);
    if (ok) await load();
  }

  // Soft delete (archive) — hides the event from every listing while keeping
  // its orders, tickets, invoices and results intact.
  async function archiveEvent() {
    if (!deleteBlocked) return;
    setArchiving(true);
    setError(null);
    let ok = false;
    try {
      const res = await fetch(`/api/campaigns/${deleteBlocked}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ softDelete: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) ok = true;
      else setError(data.error || `Could not archive this event (HTTP ${res.status}).`);
    } catch {
      setError("Could not archive this event — check your connection and try again.");
    }
    setArchiving(false);
    setDeleteBlocked(null);
    if (ok) await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Events</h1>
          <p className="mt-1 text-sm text-ink-500">Manage every event from a single, unified workspace.</p>
        </div>
        <Link href="/admin/events/new">
          <Button>
            <PlusCircle className="h-4 w-4" /> Create Event
          </Button>
        </Link>
      </div>

      {error && <div className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>}
      {canSyncFotoowl && <div className="flex flex-col gap-3 rounded-2xl border border-mist-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="font-semibold text-ink-900">FotoOwl event sync</h2><p className="mt-1 max-w-xl text-sm text-ink-500">New UNLISTEDD events create a connected gallery after their start time is saved. Events created in FotoOwl are imported as drafts for you to finish.</p></div>
        <FotoowlSyncButton onSynced={load} />
      </div>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/50" />
          <Input
            placeholder="Search events by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex gap-1 rounded-lg border border-mist-200 bg-white p-1">
          {(["ALL", "LIVE", "DRAFT"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === s ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-mist-100"
              }`}
            >
              {s === "ALL" ? "All" : s === "LIVE" ? "Live" : "Draft"}
            </button>
          ))}
        </div>
      </div>

      {!campaigns ? (
        <div className="py-20 text-center text-sm text-ink-500">Loading events…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-20 text-center">
          <p className="text-sm text-ink-500">No events match your filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c, i) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              index={i}
              onDelete={setPendingDelete}
              onGoLiveChange={handleGoLiveChange}
            />
          ))}
        </div>
      )}

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete Event">
        <p className="text-sm text-ink-600">
          This will permanently delete the event, its media, questions, participants, and quiz results. This
          action cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>

      <Modal open={!!deleteBlocked} onClose={() => { if (!archiving) setDeleteBlocked(null); }} title="Archive this event?">
        <p className="text-sm text-ink-600">
          This event has paid or refunded bookings, so it can&apos;t be permanently deleted — its sales and
          invoice records have to be kept. You can archive it instead: it disappears from every list, but its
          orders, tickets, invoices and results stay intact.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteBlocked(null)} disabled={archiving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={archiveEvent} loading={archiving}>
            Archive Event
          </Button>
        </div>
      </Modal>
    </div>
  );
}
