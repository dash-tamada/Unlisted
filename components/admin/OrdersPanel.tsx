"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { ShoppingBag, Undo2, AlertCircle, CheckCircle2, Download } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

type Order = {
  id: string;
  buyerName: string;
  buyerMobile: string;
  buyerEmail: string | null;
  quantity: number;
  totalPaise: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  refundInitiatedPaise: number | null;
  ticketTypeName: string;
  ticketPhaseName: string;
  ticketCount: number;
  couponCode: string | null;
  cancellable: boolean;
};

const STATUS_META: Record<string, { label: string; tone: "gold" | "live" | "danger" | "neutral" }> = {
  PENDING: { label: "Pending", tone: "gold" },
  PAYMENT_INITIATED: { label: "Awaiting Payment", tone: "gold" },
  PAID: { label: "Paid", tone: "live" },
  FAILED: { label: "Failed", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  CANCEL_PENDING: { label: "Cancelling…", tone: "gold" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Every native ticket order for this event, regardless of whether it's
 *  linked to a registration — this is the gap that used to leave ticket
 *  sales with no in-app view at all beyond the CSV/Excel export (see
 *  app/api/campaigns/[id]/orders/route.ts's own comment). Also where an
 *  admin can Cancel & Refund a paid order directly, same underlying
 *  lib/refunds.ts#cancelOrder as the Event Registration tab's action and
 *  the customer's own self-service button. */
export function OrdersPanel({ campaignId }: { campaignId: string }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function load() {
    setLoadError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/orders`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(data?.error || `Could not load orders (HTTP ${res.status}).`);
        return;
      }
      setOrders(data.orders || []);
    } catch {
      setLoadError("Could not load orders — check your connection and try again.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/orders/${cancelTarget.id}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelError(data.error || "Could not cancel this order.");
        return;
      }
      setCancelTarget(null);
      await load();
    } finally {
      setCancelling(false);
    }
  }

  const paidCount = orders?.filter((o) => o.status === "PAID").length ?? 0;
  const ticketsSold = orders?.filter((o) => o.status === "PAID").reduce((sum, o) => sum + o.ticketCount, 0) ?? 0;
  const grossPaise = orders?.filter((o) => o.status === "PAID").reduce((sum, o) => sum + o.totalPaise, 0) ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <ShoppingBag className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="font-display text-base font-semibold text-ink-900">Orders</h2>
            <p className="text-xs text-ink-500">Every native ticket purchase for this event — paid, cancelled, and everything in between.</p>
          </div>
        </div>

        {/* The export route has existed since this panel was built; it just
            had no button, so the full order sheet (GST breakdown, invoice
            numbers, Razorpay ids, ticket codes) was only reachable by typing
            the URL. One row per order, every status included. */}
        <div className="flex flex-wrap gap-2">
          <a href={`/api/campaigns/${campaignId}/orders/export?format=xlsx`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
          <a href={`/api/campaigns/${campaignId}/orders/export?format=csv`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
        </div>
      </div>

      {orders && orders.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:max-w-md">
          <div className="rounded-xl2 border border-mist-200 bg-white p-3">
            <p className="text-[11px] text-ink-500">Paid Orders</p>
            <p className="mt-0.5 text-lg font-semibold text-ink-900">{paidCount}</p>
          </div>
          <div className="rounded-xl2 border border-mist-200 bg-white p-3">
            <p className="text-[11px] text-ink-500">Tickets Sold</p>
            <p className="mt-0.5 text-lg font-semibold text-ink-900">{ticketsSold}</p>
          </div>
          <div className="rounded-xl2 border border-mist-200 bg-white p-3">
            <p className="text-[11px] text-ink-500">Gross</p>
            <p className="mt-0.5 text-lg font-semibold text-ink-900">₹{rupees(grossPaise)}</p>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-5 py-3 font-medium">Buyer</th>
              <th className="px-3 py-3 font-medium">Mobile</th>
              <th className="px-3 py-3 font-medium">Ticket</th>
              <th className="px-3 py-3 font-medium">Qty</th>
              <th className="px-3 py-3 font-medium">Amount</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Placed</th>
              <th className="px-3 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loadError ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-xs text-danger">
                  {loadError}
                </td>
              </tr>
            ) : !orders || orders.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-xs text-ink-500">
                  {orders === null ? "Loading…" : "No orders yet."}
                </td>
              </tr>
            ) : (
              orders.map((o) => {
                const meta = STATUS_META[o.status] || { label: o.status, tone: "neutral" as const };
                return (
                  <tr key={o.id} className="border-b border-mist-100 last:border-0">
                    <td className="px-5 py-3 font-medium text-ink-900">{o.buyerName}</td>
                    <td className="px-3 py-3 text-ink-600">{o.buyerMobile}</td>
                    <td className="px-3 py-3 text-ink-600">
                      {o.ticketTypeName} <span className="text-ink-400">· {o.ticketPhaseName}</span>
                    </td>
                    <td className="px-3 py-3 text-ink-600">{o.ticketCount || o.quantity}</td>
                    <td className="px-3 py-3 font-mono text-ink-600">₹{rupees(o.totalPaise)}</td>
                    <td className="px-3 py-3">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      {o.status === "CANCELLED" && o.refundInitiatedPaise != null && (
                        <p className="mt-1 text-[11px] text-ink-500">₹{rupees(o.refundInitiatedPaise)} refunded</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(o.createdAt), "dd MMM, HH:mm")}</td>
                    <td className="px-3 py-3">
                      {o.cancellable ? (
                        <Button size="sm" variant="danger" onClick={() => setCancelTarget(o)}>
                          <Undo2 className="h-3.5 w-3.5" /> Cancel & Refund
                        </Button>
                      ) : (
                        <span className="text-xs text-ink-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal open={!!cancelTarget} onClose={() => (cancelling ? null : setCancelTarget(null))} title={`Cancel ${cancelTarget?.buyerName ?? ""}'s order?`}>
        <div className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
            <span>
              Their {cancelTarget?.ticketCount ?? cancelTarget?.quantity} ticket(s) will be voided immediately and can no longer be used at
              the door.{" "}
              {cancelTarget?.totalPaise ? (
                <>
                  They&apos;ll be refunded to their original payment method, minus the platform&apos;s configured gateway fee (Admin →
                  Settings → Cancellations &amp; Refunds).
                </>
              ) : (
                "This order was free, so there's no refund to process."
              )}
            </span>
          </div>

          {cancelError && (
            <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {cancelError}
            </div>
          )}

          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1 justify-center" onClick={() => setCancelTarget(null)} disabled={cancelling}>
              Never Mind
            </Button>
            <Button variant="danger" className="flex-1 justify-center" loading={cancelling} onClick={confirmCancel}>
              <CheckCircle2 className="h-4 w-4" /> Cancel & Refund
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
