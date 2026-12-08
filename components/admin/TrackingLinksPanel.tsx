"use client";

import { useEffect, useState } from "react";
import { Link2, Plus, Trash2, Copy, QrCode, Check, ChevronDown, ChevronUp } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";

type TrackingLink = {
  id: string;
  name: string;
  slug: string;
  url: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  active: boolean;
  createdByName: string | null;
  createdAt: string;
  clicks: number;
  visitors: number;
  purchases: number;
  revenue: number;
  registrations: number;
};

const emptyForm = { name: "", utmSource: "", utmMedium: "", utmCampaign: "", utmContent: "", utmTerm: "" };

/** Trackable promotional links (spec section 3) — each gets a short,
 *  shareable /go/<slug> URL that logs a click and carries UTM attribution
 *  through to the event page before the visitor ever lands on it. Stats
 *  (clicks/visitors/purchases/revenue) are always the live numbers the API
 *  computed from AnalyticsEvent/Order, never a locally-tracked counter. */
export function TrackingLinksPanel({ campaignId, eventType = "TICKETED" }: { campaignId: string; eventType?: "TICKETED" | "REGISTRATION" }) {
  // A REGISTRATION event has no paid Orders — its conversion is registrations,
  // so swap the Purchases/Revenue columns for a single Registrations column.
  const isRegistration = eventType === "REGISTRATION";
  const [links, setLinks] = useState<TrackingLink[] | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/campaigns/${campaignId}/tracking-links`);
    const data = await res.json().catch(() => null);
    setLinks(data?.links || []);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) return setError("Enter a name for this link.");
    setCreating(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/tracking-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not create tracking link.");
      setForm(emptyForm);
      setShowAdvanced(false);
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(link: TrackingLink, next: boolean) {
    setLinks((prev) => (prev ? prev.map((l) => (l.id === link.id ? { ...l, active: next } : l)) : prev));
    await fetch(`/api/campaigns/${campaignId}/tracking-links/${link.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: next }),
    });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleteError(null);
    const res = await fetch(`/api/campaigns/${campaignId}/tracking-links/${pendingDelete}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setDeleteError(data.error || "Could not delete tracking link.");
      return;
    }
    setPendingDelete(null);
    await load();
  }

  async function copyUrl(link: TrackingLink) {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((id) => (id === link.id ? null : id)), 1500);
    } catch {
      // clipboard access denied — nothing to do, the URL is still visible/selectable in the row
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <Link2 className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="font-display text-base font-semibold text-ink-900">Tracking Links</h3>
            <p className="text-xs text-ink-500">Shareable links for WhatsApp, Instagram, or an influencer — see clicks, visitors, and {isRegistration ? "registrations" : "purchases"} per link.</p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Link name</label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. WhatsApp Promotion, Influencer A" />
            </div>
            <Button type="button" variant="secondary" onClick={() => setShowAdvanced((s) => !s)}>
              UTM details {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
            <Button type="submit" loading={creating}>
              <Plus className="h-4 w-4" /> Create Link
            </Button>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-mist-50 p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Source</label>
                <Input value={form.utmSource} onChange={(e) => setForm((f) => ({ ...f, utmSource: e.target.value }))} placeholder="e.g. whatsapp" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Medium</label>
                <Input value={form.utmMedium} onChange={(e) => setForm((f) => ({ ...f, utmMedium: e.target.value }))} placeholder="e.g. social" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Campaign</label>
                <Input value={form.utmCampaign} onChange={(e) => setForm((f) => ({ ...f, utmCampaign: e.target.value }))} placeholder="e.g. summer-promo" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Content</label>
                <Input value={form.utmContent} onChange={(e) => setForm((f) => ({ ...f, utmContent: e.target.value }))} placeholder="optional" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Term</label>
                <Input value={form.utmTerm} onChange={(e) => setForm((f) => ({ ...f, utmTerm: e.target.value }))} placeholder="optional" />
              </div>
            </div>
          )}
        </form>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="py-3 pl-4 pr-3 font-medium">Link</th>
              <th className="px-3 py-3 font-medium">Clicks</th>
              <th className="px-3 py-3 font-medium">Visitors</th>
              {isRegistration ? (
                <th className="px-3 py-3 font-medium">Registrations</th>
              ) : (
                <>
                  <th className="px-3 py-3 font-medium">Purchases</th>
                  <th className="px-3 py-3 font-medium">Revenue</th>
                </>
              )}
              <th className="px-3 py-3 font-medium">Active</th>
              <th className="py-3 pl-3 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!links || links.length === 0 ? (
              <tr>
                <td colSpan={isRegistration ? 6 : 7} className="py-10 text-center text-ink-500">
                  {links === null ? "Loading…" : "No tracking links yet — create one above."}
                </td>
              </tr>
            ) : (
              links.map((link) => (
                <tr key={link.id} className="border-b border-mist-100 last:border-0">
                  <td className="py-3 pl-4 pr-3">
                    <p className="font-medium text-ink-900">{link.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-ink-500">/go/{link.slug}</p>
                  </td>
                  <td className="px-3 py-3 text-ink-600">{link.clicks}</td>
                  <td className="px-3 py-3 text-ink-600">{link.visitors}</td>
                  {isRegistration ? (
                    <td className="px-3 py-3 text-ink-600">{link.registrations}</td>
                  ) : (
                    <>
                      <td className="px-3 py-3 text-ink-600">{link.purchases}</td>
                      <td className="px-3 py-3 text-ink-600">₹{link.revenue.toLocaleString("en-IN")}</td>
                    </>
                  )}
                  <td className="px-3 py-3">
                    <Toggle checked={link.active} onChange={(next) => toggleActive(link, next)} />
                  </td>
                  <td className="py-3 pl-3 pr-4">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => copyUrl(link)}
                        title="Copy link"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100"
                      >
                        {copiedId === link.id ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                      </button>
                      <a
                        href={`/api/campaigns/${campaignId}/tracking-links/${link.id}/qrcode?download=1`}
                        title="Download QR"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100"
                      >
                        <QrCode className="h-4 w-4" />
                      </a>
                      <button
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete(link.id);
                        }}
                        title="Delete"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete Tracking Link">
        <p className="text-sm text-ink-600">This removes the link. If it already has clicks or purchases recorded, deletion is blocked — deactivate it instead.</p>
        {deleteError && <p className="mt-2 text-sm text-danger">{deleteError}</p>}
        <div className="mt-6 flex justify-end gap-2">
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
