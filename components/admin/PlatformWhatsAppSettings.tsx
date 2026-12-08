"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageSquare, Save, Check, Info } from "lucide-react";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";

type Category = "UTILITY" | "MARKETING";

/**
 * Platform-wide "Custom Message" WhatsApp cost-tracking settings — see
 * lib/whatsapp-billing.ts's own comment for the full reasoning. In short:
 * the Custom Message feature sends through ONE shared Pinnacle/Meta
 * template for every organizer, and Meta can approve that template under a
 * different category than what was actually submitted (it did, twice, this
 * engagement) — so which category is currently live has to be a fact a
 * Super Admin confirms here after checking Pinnacle's own template
 * dashboard, not something this app infers. The rates below are the
 * platform DEFAULT per-message cost for organizers who haven't set their
 * own override (that override lives on each organizer's own Event Partner
 * detail page).
 */
export function PlatformWhatsAppSettings() {
  const [category, setCategory] = useState<Category | null>(null);
  const [utilityRupeesInput, setUtilityRupeesInput] = useState("");
  const [marketingRupeesInput, setMarketingRupeesInput] = useState("");
  const [broadcastRupeesInput, setBroadcastRupeesInput] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/settings/whatsapp");
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.settings) {
        setLoadError(data?.error || `Could not load WhatsApp messaging settings (HTTP ${res.status}).`);
        return;
      }
      setCategory(data.settings.customMessageCategory === "UTILITY" ? "UTILITY" : "MARKETING");
      setUtilityRupeesInput(String((data.settings.defaultWhatsappUtilityRatePaise ?? 0) / 100));
      setMarketingRupeesInput(String((data.settings.defaultWhatsappMarketingRatePaise ?? 0) / 100));
      setBroadcastRupeesInput(String((data.settings.defaultWhatsappBroadcastRatePaise ?? 100) / 100));
    } catch {
      setLoadError("Could not load WhatsApp messaging settings — check your connection and try again.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setError(null);
    const utilityRupees = parseFloat(utilityRupeesInput);
    const marketingRupees = parseFloat(marketingRupeesInput);
    const broadcastRupees = parseFloat(broadcastRupeesInput);
    if (Number.isNaN(utilityRupees) || utilityRupees < 0) {
      setError("Enter a valid Utility message rate (₹, 0 or more).");
      return;
    }
    if (Number.isNaN(marketingRupees) || marketingRupees < 0) {
      setError("Enter a valid Marketing message rate (₹, 0 or more).");
      return;
    }
    if (Number.isNaN(broadcastRupees) || broadcastRupees < 0) {
      setError("Enter a valid Campaign broadcast rate (₹, 0 or more).");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/settings/whatsapp", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customMessageCategory: category,
          defaultUtilityRateRupees: utilityRupees,
          defaultMarketingRateRupees: marketingRupees,
          defaultBroadcastRateRupees: broadcastRupees,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save WhatsApp messaging settings.");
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
            <MessageSquare className="h-4.5 w-4.5" />
          </span>
          <div>
            <CardTitle>WhatsApp Messaging</CardTitle>
            <p className="mt-0.5 text-xs text-ink-500">
              Cost tracking for outbound WhatsApp — which category the admin &quot;Custom Message&quot; broadcast is
              currently approved under in Pinnacle, and the default per-message rates charged to organizers. The
              Marketing rate bills Custom Message sends; the Utility rate also bills Feedback Form invite sends (a
              separate, always-Utility template that's never had a category problem); the Campaign rate bills the
              Campaign broadcast feature (Admin/Partner -&gt; Campaign). All rates are pre-tax — 18%
              GST is added on top of each send's total automatically.
            </p>
          </div>
        </div>
      </CardHeader>

      <CardBody>
        {loadError ? (
          <SchemaOutOfDateNotice message={loadError} onRetry={load} />
        ) : category === null ? (
          <p className="text-sm text-ink-500">Loading WhatsApp messaging settings…</p>
        ) : (
          <>
            <div className="max-w-sm">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Current template category</label>
              <div className="flex gap-2">
                <label className="flex flex-1 items-center gap-2 rounded-lg border border-mist-200 px-3.5 py-2.5 text-sm">
                  <input type="radio" checked={category === "UTILITY"} onChange={() => setCategory("UTILITY")} />
                  Utility
                </label>
                <label className="flex flex-1 items-center gap-2 rounded-lg border border-mist-200 px-3.5 py-2.5 text-sm">
                  <input type="radio" checked={category === "MARKETING"} onChange={() => setCategory("MARKETING")} />
                  Marketing
                </label>
              </div>
              <p className="mt-1 text-[11px] text-ink-500">
                Check Pinnacle&apos;s own WhatsApp Templates dashboard for the Custom Message template
                (currently <code className="rounded bg-mist-100 px-1">event_organizer_update</code>) and match this to
                whatever it actually shows there — Meta can approve a template under a different category than what
                was submitted, so this app can&apos;t infer it automatically. This only affects Custom Message — the
                Feedback Form invite template is always billed as Utility.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:max-w-2xl">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Default Utility rate (Feedback invites)</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={utilityRupeesInput}
                    onChange={(e) => setUtilityRupeesInput(e.target.value)}
                    className="pl-7"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Default Marketing rate (Custom Message)</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={marketingRupeesInput}
                    onChange={(e) => setMarketingRupeesInput(e.target.value)}
                    className="pl-7"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Default Campaign broadcast rate</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={broadcastRupeesInput}
                    onChange={(e) => setBroadcastRupeesInput(e.target.value)}
                    className="pl-7"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-[11px] text-ink-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                These are the DEFAULT, pre-tax rates, used for any organizer who hasn&apos;t been given their own
                override. Set a specific organizer&apos;s rate from their own Event Partner detail page (Admin -&gt; Event
                Partners -&gt; that partner). A rate of ₹0 simply means that category isn&apos;t billed yet, not an error.
                Every send&apos;s displayed cost already has 18% GST added on top of recipients × rate.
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
