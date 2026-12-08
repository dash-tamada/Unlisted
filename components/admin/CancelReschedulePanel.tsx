"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AlertTriangle, Ban, CalendarClock, CheckCircle2, Loader2, Send } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function toDateTimeInputValue(d: string | null): string {
  if (!d) return "";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type CancelState = {
  cancelled: boolean;
  cancelledAt?: string;
  cancelReason?: string | null;
  ordersRefunded?: number;
  totalRefundedPaise?: number;
  failedRefunds?: number;
};

type RescheduleRow = {
  id: string;
  previousStartDate: string | null;
  previousVenue: string | null;
  newStartDate: string;
  newVenue: string | null;
  venueChanged: boolean;
  createdAt: string;
  notifiedAt: string | null;
};

type RescheduleState = {
  cancelled: boolean;
  currentStartDate: string | null;
  currentVenue: string | null;
  currentVenueLink: string | null;
  history: RescheduleRow[];
  latest: RescheduleRow | null;
  tally: { accepted: number; declined: number; pending: number } | null;
};

export function CancelReschedulePanel({ campaignId }: { campaignId: string }) {
  const [subTab, setSubTab] = useState<"cancel" | "reschedule">("reschedule");

  return (
    <div className="space-y-5">
      <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
        <button
          onClick={() => setSubTab("reschedule")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
            subTab === "reschedule" ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
          )}
        >
          <CalendarClock className="h-3.5 w-3.5" /> Reschedule
        </button>
        <button
          onClick={() => setSubTab("cancel")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
            subTab === "cancel" ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
          )}
        >
          <Ban className="h-3.5 w-3.5" /> Cancel Event
        </button>
      </div>

      {subTab === "reschedule" ? <ReschedulePane campaignId={campaignId} /> : <CancelEventPane campaignId={campaignId} />}
    </div>
  );
}

function CancelEventPane({ campaignId }: { campaignId: string }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<CancelState>({ cancelled: false });
  const [reason, setReason] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/cancel-event`);
      const data = await res.json();
      setState(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function handleCancel() {
    if (!window.confirm("This will cancel the event, refund EVERY paid ticket in full, and notify every buyer over WhatsApp. This cannot be undone. Continue?")) {
      return;
    }
    setError(null);
    setCancelling(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/cancel-event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not cancel this event.");
        return;
      }
      await load();
    } finally {
      setCancelling(false);
    }
  }

  if (loading) return <p className="py-8 text-center text-sm text-ink-500">Loading…</p>;

  if (state.cancelled) {
    return (
      <div className="rounded-xl2 border border-danger/30 bg-danger/5 p-5">
        <div className="flex items-start gap-3">
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div>
            <h3 className="font-display text-sm font-semibold text-ink-900">This event has been cancelled</h3>
            {state.cancelledAt && (
              <p className="mt-1 text-xs text-ink-500">Cancelled {format(new Date(state.cancelledAt), "dd MMM yyyy, HH:mm")}</p>
            )}
            {state.cancelReason && <p className="mt-1 text-xs text-ink-600">Reason: {state.cancelReason}</p>}
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-mist-200 bg-white px-3.5 py-3">
                <p className="text-[11px] text-ink-500">Orders Refunded</p>
                <p className="mt-0.5 text-lg font-semibold text-ink-900">{state.ordersRefunded ?? 0}</p>
              </div>
              <div className="rounded-lg border border-mist-200 bg-white px-3.5 py-3">
                <p className="text-[11px] text-ink-500">Total Refunded</p>
                <p className="mt-0.5 text-lg font-semibold text-ink-900">{formatPaise(state.totalRefundedPaise ?? 0)}</p>
              </div>
              <div className="rounded-lg border border-mist-200 bg-white px-3.5 py-3">
                <p className="text-[11px] text-ink-500">Failed Refunds</p>
                <p className={cn("mt-0.5 text-lg font-semibold", (state.failedRefunds ?? 0) > 0 ? "text-danger" : "text-ink-900")}>
                  {state.failedRefunds ?? 0}
                </p>
              </div>
            </div>
            {(state.failedRefunds ?? 0) > 0 && (
              <p className="mt-2 text-xs text-danger">
                Some refunds failed at the payment gateway — check the Refunds report and retry them from there.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
        <div className="flex-1">
          <h3 className="font-display text-sm font-semibold text-ink-900">Cancel This Event</h3>
          <p className="mt-1 max-w-xl text-xs text-ink-500">
            Every currently paid ticket is refunded in full — no gateway-fee deduction — and every buyer gets a
            WhatsApp message letting them know. This cannot be undone.
          </p>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Reason (optional, kept for your own records)</label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Venue unavailable" />
          </div>

          <label className="mt-4 flex items-start gap-2 text-xs text-ink-700">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-mist-300 text-danger focus:ring-danger/40"
            />
            I understand every paid ticket buyer will be refunded in full and notified, and that this cannot be undone.
          </label>

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="mt-4 flex justify-end border-t border-mist-200 pt-4">
            <Button onClick={handleCancel} loading={cancelling} disabled={!confirmChecked} variant="danger" size="sm">
              <Ban className="h-3.5 w-3.5" /> Cancel Event &amp; Refund Everyone
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReschedulePane({ campaignId }: { campaignId: string }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<RescheduleState | null>(null);
  const [newStartDate, setNewStartDate] = useState("");
  const [newVenue, setNewVenue] = useState("");
  const [newVenueLink, setNewVenueLink] = useState("");
  const [reasonNote, setReasonNote] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ totalOrders: number; notified: number } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/reschedule`);
      const data: RescheduleState = await res.json();
      setState(data);
      setNewStartDate(toDateTimeInputValue(data.currentStartDate));
      setNewVenue(data.currentVenue || "");
      setNewVenueLink(data.currentVenueLink || "");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function handleSubmit() {
    if (!newStartDate) return;
    if (!window.confirm("This will change the event's live date/venue right away and notify every paid buyer over WhatsApp, asking them to accept or request a refund. Continue?")) {
      return;
    }
    setError(null);
    setResult(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newStartDate,
          newVenue: newVenue.trim() || null,
          newVenueLink: newVenueLink.trim() || null,
          reasonNote: reasonNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save the new date.");
        return;
      }
      setResult({ totalOrders: data.totalOrders, notified: data.notified });
      setConfirmChecked(false);
      setReasonNote("");
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !state) return <p className="py-8 text-center text-sm text-ink-500">Loading…</p>;

  if (state.cancelled) {
    return (
      <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-3 text-xs text-ink-500">
        This event has been cancelled — it can't be rescheduled.
      </p>
    );
  }

  const dateChanged = toDateTimeInputValue(state.currentStartDate) !== newStartDate;
  const venueChangedPreview = (newVenue.trim() || null) !== (state.currentVenue || null);

  return (
    <div className="space-y-5">
      {state.tally && (
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-ink-900">Latest Reschedule</h3>
          <p className="mt-1 text-xs text-ink-500">
            Announced {format(new Date(state.latest!.createdAt), "dd MMM yyyy, HH:mm")}
            {state.latest!.notifiedAt ? " — buyers notified." : " — notification still in progress."}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-mist-200 px-3.5 py-3">
              <p className="text-[11px] text-ink-500">Accepted</p>
              <p className="mt-0.5 text-lg font-semibold text-ink-900">{state.tally.accepted}</p>
            </div>
            <div className="rounded-lg border border-mist-200 px-3.5 py-3">
              <p className="text-[11px] text-ink-500">Declined &amp; Refunded</p>
              <p className="mt-0.5 text-lg font-semibold text-ink-900">{state.tally.declined}</p>
            </div>
            <div className="rounded-lg border border-mist-200 px-3.5 py-3">
              <p className="text-[11px] text-ink-500">Awaiting Response</p>
              <p className="mt-0.5 text-lg font-semibold text-ink-900">{state.tally.pending}</p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="font-display text-sm font-semibold text-ink-900">Reschedule This Event</h3>
        <p className="mt-1 max-w-xl text-xs text-ink-500">
          Saving a new date/time here updates the live event right away and asks every currently paid buyer, over
          WhatsApp, to either keep their ticket or request a full refund (no gateway-fee deduction, since the change
          isn't their choice).
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">New Date &amp; Time</label>
            <Input type="datetime-local" value={newStartDate} onChange={(e) => setNewStartDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">New Venue (optional — leave as-is if unchanged)</label>
            <Input value={newVenue} onChange={(e) => setNewVenue(e.target.value)} placeholder="Venue name" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Directions Link (optional)</label>
            <Input value={newVenueLink} onChange={(e) => setNewVenueLink(e.target.value)} placeholder="Google Maps link" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Note (optional, kept for your own records)</label>
            <Input value={reasonNote} onChange={(e) => setReasonNote(e.target.value)} placeholder="e.g. Rescheduled due to rain forecast" />
          </div>
        </div>

        {(dateChanged || venueChangedPreview) && (
          <label className="mt-4 flex items-start gap-2 text-xs text-ink-700">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
            />
            I understand this changes the live event date{venueChangedPreview ? "/venue" : ""} immediately and notifies
            every paid buyer.
          </label>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
        {result && (
          <div className="mt-3 flex items-start gap-2 rounded-lg bg-brand-50 px-3.5 py-3 text-sm text-ink-700">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            Notified {result.notified} of {result.totalOrders} affected buyers.
          </div>
        )}

        <div className="mt-4 flex justify-end border-t border-mist-200 pt-4">
          <Button
            onClick={handleSubmit}
            loading={submitting}
            disabled={!newStartDate || ((dateChanged || venueChangedPreview) && !confirmChecked)}
            size="sm"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Save &amp; Notify Buyers
          </Button>
        </div>
      </div>

      {state.history.length > 0 && (
        <div className="rounded-xl2 border border-mist-200 bg-white">
          <div className="border-b border-mist-200 px-5 py-4">
            <h4 className="font-display text-sm font-semibold text-ink-900">Reschedule History</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                  <th className="px-5 py-3 font-medium">From</th>
                  <th className="px-3 py-3 font-medium">To</th>
                  <th className="px-3 py-3 font-medium">Venue Changed</th>
                  <th className="px-3 py-3 font-medium">Announced</th>
                </tr>
              </thead>
              <tbody>
                {state.history.map((r) => (
                  <tr key={r.id} className="border-b border-mist-100 last:border-0">
                    <td className="px-5 py-3 text-ink-600">
                      {r.previousStartDate ? format(new Date(r.previousStartDate), "dd MMM yyyy, HH:mm") : "—"}
                    </td>
                    <td className="px-3 py-3 font-medium text-ink-900">{format(new Date(r.newStartDate), "dd MMM yyyy, HH:mm")}</td>
                    <td className="px-3 py-3 text-ink-600">{r.venueChanged ? "Yes" : "No"}</td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(r.createdAt), "dd MMM, HH:mm")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
