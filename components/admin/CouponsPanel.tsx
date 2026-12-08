"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TicketPercent, Plus, Download, History, Trash2, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";
import { describeCouponValue, REDEMPTION_STATUS_LABELS, type RedemptionStatus } from "@/lib/coupon-math";
import { paiseToRupeeString } from "@/lib/gst";

type Coupon = {
  id: string;
  code: string;
  description: string | null;
  discountType: string;
  percentBp: number | null;
  flatPaise: number | null;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  totalRedemptionLimit: number | null;
  perCustomerLimit: number | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  redeemedCount: number;
  remaining: number | null;
  ticketTypeIds: string[];
  ticketPhaseIds: string[];
  createdByName: string | null;
  stats: { reserved: number; redeemed: number; released: number; discountGivenPaise: number };
};

type Redemption = {
  id: string;
  couponCode: string;
  buyerName: string;
  buyerMobile: string;
  buyerEmail: string | null;
  discountPaise: number;
  orderGrossPaise: number;
  orderTotalPaise: number;
  status: RedemptionStatus;
  reservedAt: string;
  redeemedAt: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
  order: {
    id: string;
    status: string;
    quantity: number;
    invoiceNumber: string | null;
    ticketTypeName: string;
    phaseName: string;
  } | null;
};

type TicketTypeOption = { id: string; name: string; phases: { id: string; name: string }[] };

const EMPTY_FORM = {
  code: "",
  description: "",
  discountType: "PERCENTAGE" as "PERCENTAGE" | "FLAT",
  percent: "10",
  flatRupees: "",
  maxDiscountRupees: "",
  minOrderRupees: "",
  totalRedemptionLimit: "",
  perCustomerLimit: "",
  startsAt: "",
  endsAt: "",
  ticketTypeIds: [] as string[],
  ticketPhaseIds: [] as string[],
};

/**
 * Discount coupons for one event, plus the redemption history.
 *
 * The history is shown alongside the coupons rather than tucked away in a
 * report, because the two questions an organiser asks about a promotion —
 * "is it working" and "who used it" — are the same question. Released
 * (abandoned) redemptions are shown too: a coupon applied 40 times but paid
 * for 12 times is telling you something about your checkout, and hiding
 * those rows would make the promotion look healthier than it is.
 */
export function CouponsPanel({ campaignId }: { campaignId: string }) {
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [ticketTypes, setTicketTypes] = useState<TicketTypeOption[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[] | null>(null);
  const [summary, setSummary] = useState<{ redeemedCount: number; totalDiscountGivenPaise: number; totalRevenueAfterDiscountPaise: number } | null>(null);
  const [historyCouponId, setHistoryCouponId] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Coupon | null>(null);

  // Same rule as GstPanel: a failed load must surface, not silently render as
  // "no coupons yet" — which would look like working, empty state and send an
  // admin hunting for a coupon they'd already created.
  const loadCoupons = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/coupons`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.coupons) {
        setLoadError(data?.error || `Could not load coupons (HTTP ${res.status}).`);
        return;
      }
      setCoupons(data.coupons);
    } catch {
      setLoadError("Could not load coupons — check your connection and try again.");
    }
  }, [campaignId]);

  const loadTicketTypes = useCallback(async () => {
    const res = await fetch(`/api/campaigns/${campaignId}/ticket-types`);
    const data = await res.json().catch(() => null);
    setTicketTypes(
      (data?.ticketTypes || []).map((t: { id: string; name: string; phases: { id: string; name: string }[] }) => ({
        id: t.id,
        name: t.name,
        phases: (t.phases || []).map((p) => ({ id: p.id, name: p.name })),
      }))
    );
  }, [campaignId]);

  const loadRedemptions = useCallback(
    async (couponId: string | null) => {
      const qs = couponId ? `?couponId=${couponId}` : "";
      const res = await fetch(`/api/campaigns/${campaignId}/coupons/redemptions${qs}`);
      const data = await res.json().catch(() => null);
      setRedemptions(data?.redemptions || []);
      setSummary(data?.summary || null);
    },
    [campaignId]
  );

  useEffect(() => {
    loadCoupons();
    loadTicketTypes();
    loadRedemptions(null);
  }, [loadCoupons, loadTicketTypes, loadRedemptions]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/coupons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not create the coupon.");
        return;
      }
      setForm({ ...EMPTY_FORM });
      setShowForm(false);
      await loadCoupons();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(coupon: Coupon, next: boolean) {
    setCoupons((prev) => (prev ? prev.map((c) => (c.id === coupon.id ? { ...c, active: next } : c)) : prev));
    await fetch(`/api/campaigns/${campaignId}/coupons/${coupon.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: next }),
    });
    await loadCoupons();
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const res = await fetch(`/api/campaigns/${campaignId}/coupons/${pendingDelete.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    setPendingDelete(null);
    if (!res.ok) {
      setError(data.error || "Could not delete the coupon.");
      return;
    }
    await loadCoupons();
  }

  function openHistory(couponId: string | null) {
    setHistoryCouponId(couponId);
    loadRedemptions(couponId);
  }

  const historyCoupon = useMemo(() => coupons?.find((c) => c.id === historyCouponId) ?? null, [coupons, historyCouponId]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <TicketPercent className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="font-display text-base font-semibold text-ink-900">Discount coupons</h3>
              <p className="text-xs text-ink-500">Codes customers enter at checkout. GST is charged on the discounted price.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" /> New coupon
          </Button>
        </div>

        {showForm && <CouponForm form={form} setForm={setForm} ticketTypes={ticketTypes} onSubmit={handleCreate} saving={saving} />}
        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------ coupon list */}
      {loadError ? (
        <div className="rounded-xl2 border border-mist-200 bg-white p-6">
          <SchemaOutOfDateNotice message={loadError} onRetry={loadCoupons} />
        </div>
      ) : coupons === null ? (
        <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-sm text-ink-500">Loading coupons…</div>
      ) : coupons.length === 0 ? (
        <div className="rounded-xl2 border border-mist-200 bg-white p-10 text-center text-sm text-ink-500">
          No coupons yet. Create one to offer a discount at checkout.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                <th className="py-3 pl-4 pr-3 font-medium">Code</th>
                <th className="px-3 py-3 font-medium">Discount</th>
                <th className="px-3 py-3 font-medium">Limits</th>
                <th className="px-3 py-3 font-medium">Used</th>
                <th className="px-3 py-3 font-medium">Discount given</th>
                <th className="px-3 py-3 font-medium">Active</th>
                <th className="px-3 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.id} className="border-b border-mist-100 last:border-0">
                  <td className="py-3 pl-4 pr-3">
                    <p className="font-mono text-sm font-semibold text-ink-900">{c.code}</p>
                    {c.description && <p className="mt-0.5 text-[11px] text-ink-500">{c.description}</p>}
                  </td>
                  <td className="px-3 py-3 text-ink-700">{describeCouponValue(c)}</td>
                  <td className="px-3 py-3 text-[11px] text-ink-600">
                    <LimitSummary coupon={c} />
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-ink-900">
                      {c.stats.redeemed}
                      {c.totalRedemptionLimit != null && <span className="text-ink-500"> / {c.totalRedemptionLimit}</span>}
                    </p>
                    {(c.stats.reserved > 0 || c.stats.released > 0) && (
                      <p className="mt-0.5 text-[11px] text-ink-500">
                        {c.stats.reserved > 0 && `${c.stats.reserved} pending`}
                        {c.stats.reserved > 0 && c.stats.released > 0 && " · "}
                        {c.stats.released > 0 && `${c.stats.released} abandoned`}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono text-ink-700">₹{paiseToRupeeString(c.stats.discountGivenPaise)}</td>
                  <td className="px-3 py-3">
                    <Toggle checked={c.active} onChange={(next) => toggleActive(c, next)} label={`Activate ${c.code}`} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => openHistory(c.id)}
                        className="rounded-lg p-2 text-ink-500 transition-colors hover:bg-mist-100 hover:text-ink-800"
                        title="Redemption history"
                      >
                        <History className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setPendingDelete(c)}
                        className="rounded-lg p-2 text-ink-500 transition-colors hover:bg-danger/10 hover:text-danger"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* -------------------------------------------------- redemption log */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-display text-sm font-semibold text-ink-900">
              Redemption history{historyCoupon ? <span className="font-mono text-ink-600"> · {historyCoupon.code}</span> : ""}
            </h4>
            <p className="mt-1 text-xs text-ink-500">
              Every time a code was applied — including checkouts that were never paid for, shown as abandoned.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {historyCouponId && (
              <Button size="sm" variant="ghost" onClick={() => openHistory(null)}>
                Show all coupons
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const qs = historyCouponId ? `?couponId=${historyCouponId}` : "";
                window.location.href = `/api/campaigns/${campaignId}/coupons/redemptions/export${qs}`;
              }}
            >
              <Download className="h-4 w-4" /> Export
            </Button>
          </div>
        </div>

        {summary && summary.redeemedCount > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryStat label="Redeemed" value={String(summary.redeemedCount)} />
            <SummaryStat label="Discount given" value={`₹${paiseToRupeeString(summary.totalDiscountGivenPaise)}`} />
            <SummaryStat label="Revenue after discount" value={`₹${paiseToRupeeString(summary.totalRevenueAfterDiscountPaise)}`} />
          </div>
        )}

        {redemptions === null ? (
          <p className="mt-4 text-sm text-ink-500">Loading…</p>
        ) : redemptions.length === 0 ? (
          <p className="mt-4 rounded-xl bg-mist-50 px-4 py-8 text-center text-sm text-ink-500">No coupon has been used yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-3 pr-3 font-medium">Code</th>
                  <th className="px-3 py-3 font-medium">Customer</th>
                  <th className="px-3 py-3 font-medium">Tickets</th>
                  <th className="px-3 py-3 font-medium">Discount</th>
                  <th className="px-3 py-3 font-medium">Paid</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {redemptions.map((r) => (
                  <tr key={r.id} className="border-b border-mist-100 last:border-0">
                    <td className="py-3 pr-3 font-mono text-xs text-ink-800">{r.couponCode}</td>
                    <td className="px-3 py-3">
                      <p className="text-ink-900">{r.buyerName}</p>
                      <p className="text-[11px] text-ink-500">{r.buyerMobile}</p>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-ink-600">
                      {r.order ? (
                        <>
                          {r.order.quantity} × {r.order.ticketTypeName}
                          <span className="block text-ink-500">{r.order.phaseName}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-ink-700">₹{paiseToRupeeString(r.discountPaise)}</td>
                    <td className="px-3 py-3 font-mono text-ink-700">₹{paiseToRupeeString(r.orderTotalPaise)}</td>
                    <td className="px-3 py-3">
                      <StatusPill redemption={r} />
                    </td>
                    <td className="px-3 py-3 text-[11px] text-ink-500">
                      {new Date(r.redeemedAt || r.reservedAt).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete coupon?">
        <p className="text-sm text-ink-600">
          Delete <span className="font-mono font-semibold">{pendingDelete?.code}</span>? Coupons that have already been used can&apos;t be
          deleted — deactivate those instead so the record of who used them is kept.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-mist-200 bg-mist-50 px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-0.5 font-display text-lg font-semibold text-ink-900">{value}</p>
    </div>
  );
}

function StatusPill({ redemption }: { redemption: Redemption }) {
  // A refunded order keeps its REDEEMED redemption (capacity is deliberately
  // not returned on refund), so the order's own status is surfaced here —
  // otherwise a refunded sale would be indistinguishable from a good one.
  const refunded = redemption.order?.status === "REFUNDED";
  const label = refunded ? "Refunded" : REDEMPTION_STATUS_LABELS[redemption.status];
  const tone =
    refunded || redemption.status === "RELEASED"
      ? "bg-mist-100 text-ink-600"
      : redemption.status === "REDEEMED"
        ? "bg-success/10 text-success"
        : "bg-gold-400/15 text-ink-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ${tone}`} title={redemption.releaseReason || undefined}>
      {redemption.status === "RELEASED" ? "Abandoned" : label}
    </span>
  );
}

function LimitSummary({ coupon }: { coupon: Coupon }) {
  const bits: string[] = [];
  if (coupon.totalRedemptionLimit != null) bits.push(`${coupon.totalRedemptionLimit} total`);
  if (coupon.perCustomerLimit != null) bits.push(`${coupon.perCustomerLimit} per customer`);
  if (coupon.minOrderPaise > 0) bits.push(`min ₹${Math.round(coupon.minOrderPaise / 100)}`);
  if (coupon.startsAt || coupon.endsAt) {
    const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    bits.push(`${coupon.startsAt ? fmt(coupon.startsAt) : "—"} → ${coupon.endsAt ? fmt(coupon.endsAt) : "—"}`);
  }
  if (coupon.ticketTypeIds.length || coupon.ticketPhaseIds.length) {
    bits.push(`${coupon.ticketTypeIds.length + coupon.ticketPhaseIds.length} restriction(s)`);
  }
  return <>{bits.length ? bits.join(" · ") : "No limits"}</>;
}

function CouponForm({
  form,
  setForm,
  ticketTypes,
  onSubmit,
  saving,
}: {
  form: typeof EMPTY_FORM;
  setForm: (f: typeof EMPTY_FORM) => void;
  ticketTypes: TicketTypeOption[];
  onSubmit: (e: React.FormEvent) => void;
  saving: boolean;
}) {
  const set = <K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) => setForm({ ...form, [key]: value });

  function toggleId(list: "ticketTypeIds" | "ticketPhaseIds", id: string) {
    const current = form[list];
    set(list, current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-5 border-t border-mist-200 pt-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Coupon code</label>
          <Input
            value={form.code}
            onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s+/g, ""))}
            placeholder="SUMMER20"
            className="font-mono"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Description (internal)</label>
          <Input value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Instagram launch promo" />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Discount</label>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-xl border border-mist-200 p-1">
            {(["PERCENTAGE", "FLAT"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => set("discountType", t)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  form.discountType === t ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-mist-50"
                }`}
              >
                {t === "PERCENTAGE" ? "Percentage" : "Flat ₹"}
              </button>
            ))}
          </div>

          {form.discountType === "PERCENTAGE" ? (
            <>
              <div className="w-28">
                <Input value={form.percent} onChange={(e) => set("percent", e.target.value)} inputMode="decimal" placeholder="20" />
              </div>
              <div className="w-44">
                <label className="mb-1 block text-[11px] text-ink-500">Max discount (₹)</label>
                <Input
                  value={form.maxDiscountRupees}
                  onChange={(e) => set("maxDiscountRupees", e.target.value)}
                  inputMode="numeric"
                  placeholder="No cap"
                />
              </div>
            </>
          ) : (
            <div className="w-32">
              <Input value={form.flatRupees} onChange={(e) => set("flatRupees", e.target.value)} inputMode="numeric" placeholder="250" />
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Total uses</label>
          <Input
            value={form.totalRedemptionLimit}
            onChange={(e) => set("totalRedemptionLimit", e.target.value)}
            inputMode="numeric"
            placeholder="Unlimited"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Per customer</label>
          <Input
            value={form.perCustomerLimit}
            onChange={(e) => set("perCustomerLimit", e.target.value)}
            inputMode="numeric"
            placeholder="Unlimited"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Min order (₹)</label>
          <Input value={form.minOrderRupees} onChange={(e) => set("minOrderRupees", e.target.value)} inputMode="numeric" placeholder="None" />
        </div>
        <div />
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Valid from</label>
          <Input type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Valid until</label>
          <Input type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
        </div>
      </div>

      {ticketTypes.length > 0 && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Applies to</label>
          <p className="mb-2 text-[11px] text-ink-500">Leave everything unchecked to apply this coupon to all tickets for this event.</p>
          <div className="space-y-2">
            {ticketTypes.map((t) => (
              <div key={t.id} className="rounded-xl border border-mist-200 p-3">
                <label className="flex items-center gap-2 text-sm text-ink-800">
                  <input
                    type="checkbox"
                    checked={form.ticketTypeIds.includes(t.id)}
                    onChange={() => toggleId("ticketTypeIds", t.id)}
                    className="h-4 w-4 rounded border-mist-300"
                  />
                  {t.name}
                </label>
                {t.phases.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-3 pl-6">
                    {t.phases.map((p) => (
                      <label key={p.id} className="flex items-center gap-1.5 text-[11px] text-ink-600">
                        <input
                          type="checkbox"
                          checked={form.ticketPhaseIds.includes(p.id)}
                          onChange={() => toggleId("ticketPhaseIds", p.id)}
                          className="h-3.5 w-3.5 rounded border-mist-300"
                        />
                        {p.name}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Create coupon
        </Button>
      </div>
    </form>
  );
}
