"use client";

import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { GST_SLAB_PRESETS, computePricing, paiseToRupeeString } from "@/lib/gst";

/**
 * CGST/SGST inputs with a live worked example, shared by the platform GST
 * settings (Admin -> Settings) and the per-ticket-type override on an event's
 * GST tab — so the two screens can't drift into explaining the same setting
 * differently.
 *
 * The worked example is the point of this component. "Price includes GST" is
 * the setting organisers get wrong most often, and the consequence — whether
 * ₹1,000 means the customer pays ₹1,000 or ₹1,180 — is otherwise invisible
 * until the first sale lands. Showing both numbers as they type removes the
 * guesswork.
 */
export function GstRateEditor({
  cgst,
  sgst,
  includesGst,
  onCgst,
  onSgst,
  onIncludesGst,
}: {
  cgst: string;
  sgst: string;
  includesGst: boolean;
  onCgst: (v: string) => void;
  onSgst: (v: string) => void;
  onIncludesGst: (v: boolean) => void;
}) {
  const cgstBp = Math.round((Number(cgst) || 0) * 100);
  const sgstBp = Math.round((Number(sgst) || 0) * 100);

  const example = computePricing({
    grossListedPaise: 100_000, // ₹1,000
    gstEnabled: true,
    cgstRateBp: cgstBp,
    sgstRateBp: sgstBp,
    priceIncludesGst: includesGst,
  });

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {GST_SLAB_PRESETS.map((preset) => {
          const half = preset.totalBp / 2 / 100;
          const isActive = cgstBp + sgstBp === preset.totalBp;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                onCgst(String(half));
                onSgst(String(half));
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive ? "border-brand-400 bg-brand-50 text-brand-700" : "border-mist-200 text-ink-600 hover:border-mist-300"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">CGST %</label>
          <Input value={cgst} onChange={(e) => onCgst(e.target.value)} inputMode="decimal" placeholder="9" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">SGST %</label>
          <Input value={sgst} onChange={(e) => onSgst(e.target.value)} inputMode="decimal" placeholder="9" />
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-mist-200 bg-mist-50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-ink-800">Ticket price includes GST</p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              {includesGst
                ? "The price you set is what the customer pays. Tax is worked backwards out of it."
                : "Tax is added on top of the price you set, so the customer pays more than the listed price."}
            </p>
          </div>
          <Toggle checked={includesGst} onChange={onIncludesGst} label="Price includes GST" />
        </div>

        <div className="mt-3 border-t border-mist-200 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">On a ₹1,000 ticket</p>
          <dl className="mt-1.5 space-y-1 text-xs text-ink-700">
            <div className="flex justify-between">
              <dt>Taxable value</dt>
              <dd className="font-mono">₹{paiseToRupeeString(example.taxableValuePaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>CGST</dt>
              <dd className="font-mono">₹{paiseToRupeeString(example.cgstAmountPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>SGST</dt>
              <dd className="font-mono">₹{paiseToRupeeString(example.sgstAmountPaise)}</dd>
            </div>
            <div className="flex justify-between border-t border-mist-200 pt-1 font-semibold text-ink-900">
              <dt>Customer pays</dt>
              <dd className="font-mono">₹{paiseToRupeeString(example.totalPaise)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
