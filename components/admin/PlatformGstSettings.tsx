"use client";

import { useCallback, useEffect, useState } from "react";
import { Receipt, AlertTriangle, Save, Check, Info } from "lucide-react";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";
import { formatInvoiceNumber } from "@/lib/invoice-format";

type GstSettings = {
  gstEnabled: boolean;
  gstin: string | null;
  gstLegalName: string | null;
  invoicePrefix: string | null;
  invoiceSequence: number;
};

/**
 * The invoicing entity's GST identity: GSTIN, registered legal name, and the
 * invoice number series.
 *
 * Only company-level facts live here. Tax RATES are set on each event's GST
 * tab, because they vary by event — so this screen deliberately has no rate
 * fields, and says so, rather than leaving an admin hunting for them.
 */
export function PlatformGstSettings() {
  const [settings, setSettings] = useState<GstSettings | null>(null);
  const [invoicedOrderCount, setInvoicedOrderCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [gstin, setGstin] = useState("");
  const [legalName, setLegalName] = useState("");
  const [invoicePrefix, setInvoicePrefix] = useState("");

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/settings/gst");
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.settings) {
        setLoadError(data?.error || `Could not load GST settings (HTTP ${res.status}).`);
        return;
      }
      const s: GstSettings = data.settings;
      setSettings(s);
      setInvoicedOrderCount(data.invoicedOrderCount || 0);
      setGstin(s.gstin || "");
      setLegalName(s.gstLegalName || "");
      setInvoicePrefix(s.invoicePrefix || "");
    } catch {
      setLoadError("Could not load GST settings — check your connection and try again.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(body: Record<string, unknown>) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/settings/gst", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save GST settings.");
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
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Receipt className="h-4.5 w-4.5" />
            </span>
            <div>
              <CardTitle>GST &amp; Tax Invoicing</CardTitle>
              <p className="mt-0.5 text-xs text-ink-500">
                Your company&apos;s GST number and invoice numbering. Tax rates are set per event.
              </p>
            </div>
          </div>
          {settings && (
            <div className="flex shrink-0 items-center gap-2.5">
              <span className="text-xs font-medium text-ink-600">{settings.gstEnabled ? "Enabled" : "Disabled"}</span>
              <Toggle
                checked={settings.gstEnabled}
                onChange={(next) => patch({ gstEnabled: next, gstin: gstin.trim().toUpperCase() })}
                label="Enable GST"
              />
            </div>
          )}
        </div>
      </CardHeader>

      <CardBody>
        {loadError ? (
          <SchemaOutOfDateNotice message={loadError} onRetry={load} />
        ) : !settings ? (
          <p className="text-sm text-ink-500">Loading GST settings…</p>
        ) : (
          <>
            {invoicedOrderCount > 0 && (
              <div className="mb-5 flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                <span>
                  {invoicedOrderCount} tax invoice{invoicedOrderCount !== 1 ? "s have" : " has"} already been issued under these details.
                  Changes apply to future invoices only — issued ones keep the GSTIN they were issued under, which is correct and must not be
                  revised retrospectively.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">GSTIN</label>
                <Input
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="36AABCT1332L1ZN"
                  maxLength={15}
                  className="font-mono"
                />
                <p className="mt-1 text-[11px] text-ink-500">Appears on every tax invoice this platform issues.</p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Registered legal name</label>
                <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="As printed on your GST certificate" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Invoice number prefix</label>
                <Input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} placeholder="e.g. INV/2026" />
                <p className="mt-1 text-[11px] text-ink-500">
                  Next invoice: <span className="font-mono">{formatInvoiceNumber(invoicePrefix, settings.invoiceSequence + 1)}</span>
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-[11px] text-ink-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <span className="font-medium text-ink-800">CGST/SGST rates and place of supply are set on each event</span>, under its GST
                tab — they vary by event, and the place of supply is legally the venue&apos;s state. The invoice series is shared across all
                events, because GST requires the numbering for a GSTIN to be unique and unbroken; it only ever moves forward and can&apos;t be
                edited backwards.
              </span>
            </div>

            {error && <p className="mt-4 text-sm text-danger">{error}</p>}

            <div className="mt-5 flex items-center gap-3">
              <Button
                loading={saving}
                onClick={() =>
                  patch({
                    gstin: gstin.trim().toUpperCase(),
                    gstLegalName: legalName.trim(),
                    invoicePrefix: invoicePrefix.trim(),
                  })
                }
              >
                <Save className="h-4 w-4" /> Save GST details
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
