"use client";

import { useCallback, useEffect, useState } from "react";
import { Undo2, Save, Check, Info } from "lucide-react";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";

/**
 * Platform-wide cancellation & refund settings — right now just the
 * gateway-fee deduction: Razorpay doesn't hand its own transaction fee
 * back when a payment is refunded, so a full refund would mean eating that
 * fee out of the platform's own pocket every time someone cancels. This is
 * the % of the ticket price withheld before requesting the refund (see
 * lib/refunds.ts#cancelOrder — used by both the customer's own "Cancel
 * Booking" button and the admin "Cancel & Refund" action on the Event
 * Registration tab).
 */
export function PlatformRefundSettings() {
  const [feeBp, setFeeBp] = useState<number | null>(null);
  const [feePercentInput, setFeePercentInput] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/settings/refund");
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.settings) {
        setLoadError(data?.error || `Could not load refund settings (HTTP ${res.status}).`);
        return;
      }
      setFeeBp(data.settings.refundGatewayFeeBp);
      setFeePercentInput(String(data.settings.refundGatewayFeeBp / 100));
    } catch {
      setLoadError("Could not load refund settings — check your connection and try again.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setError(null);
    const percent = parseFloat(feePercentInput);
    if (Number.isNaN(percent) || percent < 0 || percent > 100) {
      setError("Enter a percentage between 0 and 100.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/settings/refund", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refundGatewayFeePercent: percent }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save refund settings.");
        return;
      }
      await load();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <Undo2 className="h-4.5 w-4.5" />
          </span>
          <div>
            <CardTitle>Cancellations &amp; Refunds</CardTitle>
            <p className="mt-0.5 text-xs text-ink-500">
              Ticket cancellations are self-service (up to 24 hours before the event) and refunded automatically via Razorpay.
            </p>
          </div>
        </div>
      </CardHeader>

      <CardBody>
        {loadError ? (
          <SchemaOutOfDateNotice message={loadError} onRetry={load} />
        ) : feeBp === null ? (
          <p className="text-sm text-ink-500">Loading refund settings…</p>
        ) : (
          <>
            <div className="max-w-xs">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Gateway fee deducted from refunds</label>
              <div className="relative">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={feePercentInput}
                  onChange={(e) => setFeePercentInput(e.target.value)}
                  className="pr-8"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">%</span>
              </div>
              <p className="mt-1 text-[11px] text-ink-500">
                A ₹1,000 ticket cancelled with this at 2.36% refunds ₹976.40 — Razorpay keeps its fee either way, so this keeps it from
                coming out of the platform&apos;s pocket on every cancellation.
              </p>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-[11px] text-ink-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Cancellation itself isn&apos;t optional per event — every paid ticket can be cancelled by its buyer (from My Bookings) or by
                staff (from the event&apos;s Event Registration tab) until 24 hours before the event starts, after which cancellation is
                blocked entirely. This setting only controls how much of the refund is withheld to cover Razorpay&apos;s own fee.
              </span>
            </div>

            {error && <p className="mt-4 text-sm text-danger">{error}</p>}

            <div className="mt-5 flex items-center gap-3">
              <Button loading={saving} onClick={save}>
                <Save className="h-4 w-4" /> Save
              </Button>
              {saved && (
                <span className="flex items-center gap-1.5 text-sm text-success">
                  <Check className="h-4 w-4" /> Saved
                </span>
              )}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
