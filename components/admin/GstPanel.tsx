"use client";

import { useCallback, useEffect, useState } from "react";
import { Receipt, Download, AlertTriangle, Info, MapPin, Lock, Save } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { GstRateEditor } from "@/components/admin/GstRateEditor";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";
import { GST_STATE_CODES, bpToPercentString, placeOfSupplyLabel } from "@/lib/gst";

type PlatformGst = { gstEnabled: boolean; gstin: string | null; gstLegalName: string | null };

type CampaignGst = {
  id: string;
  cgstRateBp: number;
  sgstRateBp: number;
  priceIncludesGst: boolean;
  hsnSacCode: string | null;
  placeOfSupplyCode: string | null;
  placeOfSupplyName: string | null;
};

type TicketTypeGst = {
  id: string;
  name: string;
  gstEnabled: boolean;
  cgstRateBp: number;
  sgstRateBp: number;
  priceIncludesGst: boolean;
  hsnSacCode: string | null;
};

/**
 * The GST tab on a single event — where the tax rate actually lives.
 *
 * The company's GSTIN and invoice series are platform-wide and shown
 * read-only; everything about how much tax this event charges is editable
 * here, because it varies by event. A ticket type can override the event rate
 * for itself further down.
 */
export function GstPanel({ campaignId }: { campaignId: string }) {
  const [platform, setPlatform] = useState<PlatformGst | null>(null);
  const [campaign, setCampaign] = useState<CampaignGst | null>(null);
  const [ticketTypes, setTicketTypes] = useState<TicketTypeGst[]>([]);
  const [invoicedOrderCount, setInvoicedOrderCount] = useState(0);
  const [missingRate, setMissingRate] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Draft state — percentages held as typed strings so a half-finished "2."
  // isn't coerced mid-keystroke.
  const [cgst, setCgst] = useState("0");
  const [sgst, setSgst] = useState("0");
  const [includesGst, setIncludesGst] = useState(true);
  const [sacCode, setSacCode] = useState("");
  const [placeCode, setPlaceCode] = useState("");

  const [gstrFrom, setGstrFrom] = useState("");
  const [gstrTo, setGstrTo] = useState("");

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gst`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.campaign) {
        setLoadError(data?.error || `Could not load GST settings (HTTP ${res.status}).`);
        return;
      }
      const c: CampaignGst = data.campaign;
      setPlatform(data.platform);
      setCampaign(c);
      setTicketTypes(data.ticketTypes || []);
      setInvoicedOrderCount(data.invoicedOrderCount || 0);
      setMissingRate(Boolean(data.missingRate));
      setCgst(bpToPercentString(c.cgstRateBp));
      setSgst(bpToPercentString(c.sgstRateBp));
      setIncludesGst(c.priceIncludesGst);
      setSacCode(c.hsnSacCode || "");
      setPlaceCode(c.placeOfSupplyCode || "");
    } catch {
      setLoadError("Could not load GST settings — check your connection and try again.");
    }
  }, [campaignId]);

  useEffect(() => {
    load();
  }, [load]);

  async function patchCampaign(body: Record<string, unknown>) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gst`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save this event's GST settings.");
        return;
      }
      await load();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  async function patchTicketType(id: string, body: Record<string, unknown>) {
    setError(null);
    const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not save the ticket type's GST settings.");
      return;
    }
    await load();
  }

  function downloadGstr() {
    const qs = new URLSearchParams();
    if (gstrFrom) qs.set("from", gstrFrom);
    if (gstrTo) qs.set("to", gstrTo);
    window.location.href = `/api/campaigns/${campaignId}/gstr/export?${qs.toString()}`;
  }

  if (loadError) {
    return (
      <div className="rounded-xl2 border border-mist-200 bg-white p-6">
        <SchemaOutOfDateNotice message={loadError} onRetry={load} />
      </div>
    );
  }

  if (!campaign) {
    return <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-sm text-ink-500">Loading GST settings…</div>;
  }

  const gstOff = !platform || !platform.gstEnabled;

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ company identity */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Receipt className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="font-display text-base font-semibold text-ink-900">GST</h3>
              <p className="text-xs text-ink-500">Set this event&apos;s tax rate and place of supply.</p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              gstOff ? "bg-mist-100 text-ink-600" : "bg-success/10 text-success"
            }`}
          >
            {gstOff ? "GST disabled" : "GST enabled"}
          </span>
        </div>

        {gstOff ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-xs text-ink-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              GST isn&apos;t switched on for the company yet, so no tax is charged on any event. A Super Admin can add the GSTIN and enable it
              in <span className="font-medium text-ink-800">Settings → GST &amp; Tax Invoicing</span>. You can still set this event&apos;s rate
              below, ready for when it&apos;s enabled.
            </span>
          </div>
        ) : (
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-600">
            <span>
              Invoices issued as <span className="font-medium text-ink-800">{platform.gstLegalName || "—"}</span>
            </span>
            <span className="font-mono text-ink-800">{platform.gstin}</span>
            <span className="flex items-center gap-1.5 text-[11px] text-ink-500">
              <Lock className="h-3 w-3" /> Managed in Settings
            </span>
          </p>
        )}

        {missingRate && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
            <span>
              <span className="font-medium">This event has no GST rate set</span>, so tickets are currently being sold with no tax charged.
              Set the rate below before you start selling — tax can&apos;t be added to a sale after the fact.
            </span>
          </div>
        )}

        {invoicedOrderCount > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
            <span>
              {invoicedOrderCount} order{invoicedOrderCount !== 1 ? "s have" : " has"} already been invoiced for this event. Rate changes apply
              to future sales only — issued invoices keep the rate they were charged at.
            </span>
          </div>
        )}
      </div>

      {/* -------------------------------------------------- the event rate */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h4 className="font-display text-sm font-semibold text-ink-900">Tax rate for this event</h4>
        <p className="mt-1 text-xs text-ink-500">
          Applies to every ticket type in this event unless one is given its own rate below.
        </p>

        <GstRateEditor cgst={cgst} sgst={sgst} includesGst={includesGst} onCgst={setCgst} onSgst={setSgst} onIncludesGst={setIncludesGst} />

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block flex items-center gap-1.5 text-xs font-medium text-ink-600">
              <MapPin className="h-3.5 w-3.5" /> Place of supply
            </label>
            <select
              value={placeCode}
              onChange={(e) => setPlaceCode(e.target.value)}
              className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/40"
            >
              <option value="">Select a state…</option>
              {GST_STATE_CODES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-ink-500">
              For event admission this is the <span className="font-medium text-ink-700">venue&apos;s</span> state — not your office&apos;s.
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">SAC code</label>
            <Input value={sacCode} onChange={(e) => setSacCode(e.target.value)} placeholder="998554" className="font-mono" />
            <p className="mt-1 text-[11px] text-ink-500">998554 covers event ticket booking. Used on the GSTR-1 HSN summary.</p>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-danger">{error}</p>}

        <div className="mt-5 flex items-center gap-3">
          <Button
            loading={saving}
            onClick={() =>
              patchCampaign({
                cgstPercent: cgst,
                sgstPercent: sgst,
                priceIncludesGst: includesGst,
                hsnSacCode: sacCode.trim(),
                placeOfSupplyCode: placeCode,
              })
            }
          >
            <Save className="h-4 w-4" /> Save event GST
          </Button>
          {saved && <span className="text-sm text-success">Saved.</span>}
          <span className="text-xs text-ink-500">
            Currently: {placeOfSupplyLabel(campaign.placeOfSupplyCode, campaign.placeOfSupplyName) || "no place of supply set"}
          </span>
        </div>
      </div>

      {/* ------------------------------------------------- per ticket type */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h4 className="font-display text-sm font-semibold text-ink-900">Rate per ticket type</h4>
        <p className="mt-1 text-xs text-ink-500">
          Optional. Every ticket type uses this event&apos;s rate unless you override it here — useful when a food-inclusive VIP ticket sits
          in a different slab from general admission.
        </p>

        {ticketTypes.length === 0 ? (
          <p className="mt-4 rounded-xl bg-mist-50 px-4 py-6 text-center text-sm text-ink-500">
            No ticket types yet — create them on the Tickets tab first.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {ticketTypes.map((t) => (
              <TicketTypeGstRow key={t.id} ticketType={t} campaign={campaign} onSave={(body) => patchTicketType(t.id, body)} />
            ))}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------ GSTR export */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h4 className="font-display text-sm font-semibold text-ink-900">GSTR-1 download</h4>
        <p className="mt-1 text-xs text-ink-500">
          A workbook with the B2CS rate-wise summary, HSN summary, full invoice register and refunds — plus a summary sheet that checks the
          figures balance before you file.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="sm:w-48">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">From</label>
            <Input type="date" value={gstrFrom} onChange={(e) => setGstrFrom(e.target.value)} />
          </div>
          <div className="sm:w-48">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">To</label>
            <Input type="date" value={gstrTo} onChange={(e) => setGstrTo(e.target.value)} />
          </div>
          <Button variant="secondary" onClick={downloadGstr}>
            <Download className="h-4 w-4" /> Download GSTR-1 workbook
          </Button>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-[11px] text-ink-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            This covers this event only. GSTR-1 is filed per GSTIN and must consolidate everything that entity supplied in the period — treat
            it as a working to hand your accountant, not a completed return. Leave the dates blank to export everything.
          </span>
        </div>
      </div>
    </div>
  );
}

function TicketTypeGstRow({
  ticketType,
  campaign,
  onSave,
}: {
  ticketType: TicketTypeGst;
  campaign: CampaignGst;
  onSave: (body: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  // Seeded from the EVENT rate when this type has no override, so opening the
  // editor starts from what's actually in force rather than 0%.
  const [cgst, setCgst] = useState(bpToPercentString(ticketType.gstEnabled ? ticketType.cgstRateBp : campaign.cgstRateBp));
  const [sgst, setSgst] = useState(bpToPercentString(ticketType.gstEnabled ? ticketType.sgstRateBp : campaign.sgstRateBp));
  const [includesGst, setIncludesGst] = useState(ticketType.gstEnabled ? ticketType.priceIncludesGst : campaign.priceIncludesGst);
  const [sac, setSac] = useState(ticketType.hsnSacCode || "");

  return (
    <div className="rounded-xl border border-mist-200">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
        <div>
          <p className="text-sm font-medium text-ink-900">{ticketType.name}</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            {ticketType.gstEnabled ? (
              <>
                <span className="font-medium text-brand-600">Override:</span>{" "}
                {bpToPercentString(ticketType.cgstRateBp + ticketType.sgstRateBp)}% ({bpToPercentString(ticketType.cgstRateBp)}% CGST +{" "}
                {bpToPercentString(ticketType.sgstRateBp)}% SGST) · {ticketType.priceIncludesGst ? "price includes GST" : "GST added on top"}
              </>
            ) : (
              <>
                Event rate — {bpToPercentString(campaign.cgstRateBp + campaign.sgstRateBp)}% ·{" "}
                {campaign.priceIncludesGst ? "price includes GST" : "GST added on top"}
              </>
            )}
          </p>
        </div>
        <span className="shrink-0 text-xs text-ink-500">{open ? "Close" : "Override"}</span>
      </button>

      {open && (
        <div className="border-t border-mist-200 px-4 pb-4 pt-3">
          <GstRateEditor cgst={cgst} sgst={sgst} includesGst={includesGst} onCgst={setCgst} onSgst={setSgst} onIncludesGst={setIncludesGst} />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-48">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">SAC code</label>
              <Input value={sac} onChange={(e) => setSac(e.target.value)} placeholder="Event default" className="font-mono" />
            </div>
            <Button
              size="sm"
              onClick={() => {
                onSave({ gstEnabled: true, cgstPercent: cgst, sgstPercent: sgst, priceIncludesGst: includesGst, hsnSacCode: sac.trim() });
                setOpen(false);
              }}
            >
              Save override
            </Button>
            {ticketType.gstEnabled && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onSave({ gstEnabled: false });
                  setOpen(false);
                }}
              >
                Use event rate
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
