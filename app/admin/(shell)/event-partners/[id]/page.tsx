"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Building2, ShieldOff, ShieldCheck, ExternalLink, Ban, Trash2, MessageSquare, Save, Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type OrgDetail = {
  id: string;
  name: string;
  logoUrl: string | null;
  contactName: string | null;
  contactMobile: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  companySetupCompleted: boolean;
  createdAt: string;
  whatsappUtilityRatePaise: number | null;
  whatsappMarketingRatePaise: number | null;
  whatsappBroadcastRatePaise: number | null;
};
type Stats = { totalEvents: number; liveEvents: number; pendingApprovalEvents: number; ticketsSold: number; orderCount: number; revenue: number };
type EventRow = { id: string; name: string; status: string; approvalStatus: string; startDate: string | null; createdAt: string };
type TeamRow = { id: string; name: string; mobile: string; role: string; createdAt: string };

const APPROVAL_LABEL: Record<string, string> = {
  NOT_SUBMITTED: "Not Submitted",
  PENDING_APPROVAL: "Pending Approval",
  CHANGES_REQUESTED: "Changes Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PENDING_REAPPROVAL: "Pending Reapproval",
};

export default function EventPartnerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [suspendModalOpen, setSuspendModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [pauseLiveEvents, setPauseLiveEvents] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // WhatsApp Custom Message rate override (blank = use the platform
  // default from Admin -> Settings, not "free") — see
  // lib/whatsapp-billing.ts's own comment for the full reasoning.
  const [utilityRateInput, setUtilityRateInput] = useState("");
  const [marketingRateInput, setMarketingRateInput] = useState("");
  const [broadcastRateInput, setBroadcastRateInput] = useState("");
  const [rateSaving, setRateSaving] = useState(false);
  const [rateSaved, setRateSaved] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/organizations/${params.id}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.organization) {
      setNotFound(true);
      return;
    }
    setOrg(data.organization);
    setStats(data.stats);
    setEvents(data.events || []);
    setTeam(data.team || []);
    setUtilityRateInput(
      data.organization.whatsappUtilityRatePaise != null ? String(data.organization.whatsappUtilityRatePaise / 100) : ""
    );
    setMarketingRateInput(
      data.organization.whatsappMarketingRatePaise != null ? String(data.organization.whatsappMarketingRatePaise / 100) : ""
    );
    setBroadcastRateInput(
      data.organization.whatsappBroadcastRatePaise != null ? String(data.organization.whatsappBroadcastRatePaise / 100) : ""
    );
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveWhatsAppRates() {
    setRateError(null);
    const utility = utilityRateInput.trim() === "" ? null : parseFloat(utilityRateInput);
    const marketing = marketingRateInput.trim() === "" ? null : parseFloat(marketingRateInput);
    const broadcast = broadcastRateInput.trim() === "" ? null : parseFloat(broadcastRateInput);
    if (utility !== null && (Number.isNaN(utility) || utility < 0)) {
      setRateError("Enter a valid Utility rate (₹, 0 or more), or leave it blank to use the platform default.");
      return;
    }
    if (marketing !== null && (Number.isNaN(marketing) || marketing < 0)) {
      setRateError("Enter a valid Marketing rate (₹, 0 or more), or leave it blank to use the platform default.");
      return;
    }
    if (broadcast !== null && (Number.isNaN(broadcast) || broadcast < 0)) {
      setRateError("Enter a valid Campaign broadcast rate (₹, 0 or more), or leave it blank to use the platform default.");
      return;
    }
    setRateSaving(true);
    try {
      const res = await fetch(`/api/organizations/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whatsappUtilityRateRupees: utility,
          whatsappMarketingRateRupees: marketing,
          whatsappBroadcastRateRupees: broadcast,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRateError(data.error || "Could not save WhatsApp messaging rates.");
        return;
      }
      await load();
      setRateSaved(true);
      setTimeout(() => setRateSaved(false), 2500);
    } finally {
      setRateSaving(false);
    }
  }

  async function setStatus(status: "ACTIVE" | "SUSPENDED" | "DISABLED", pause = false) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/organizations/${params.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, pauseLiveEvents: pause }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not update this partner's account status.");
        return;
      }
      setSuspendModalOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function deletePartner() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/organizations/${params.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not delete this partner.");
        setDeleteModalOpen(false);
        return;
      }
      router.push("/admin/event-partners");
    } finally {
      setBusy(false);
    }
  }

  if (notFound) return <div className="py-20 text-center text-sm text-ink-500">Partner not found.</div>;
  if (!org || !stats) return <div className="py-20 text-center text-sm text-ink-500">Loading partner…</div>;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/event-partners" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Event Partners
        </Link>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-mist-100">
              {org.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={org.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-5 w-5 text-ink-400" />
              )}
            </span>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">{org.name}</h1>
                <Badge tone={org.status === "ACTIVE" ? "live" : org.status === "SUSPENDED" ? "gold" : "danger"}>
                  {org.status.charAt(0) + org.status.slice(1).toLowerCase()}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-ink-500">Partner since {new Date(org.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/admin/events?organizationId=${org.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-4 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> View Events
            </Link>
            {org.status === "ACTIVE" ? (
              <button
                onClick={() => setSuspendModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger/10"
              >
                <ShieldOff className="h-3.5 w-3.5" /> Suspend
              </button>
            ) : (
              <button
                onClick={() => setStatus("ACTIVE")}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink-900 px-4 py-2 text-xs font-semibold text-white hover:bg-ink-800 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Enable Account
              </button>
            )}
            {org.status !== "DISABLED" && (
              <button
                onClick={() => setStatus("DISABLED")}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" /> Revoke
              </button>
            )}
            <button
              onClick={() => setDeleteModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </div>
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Total Events", value: stats.totalEvents },
          { label: "Live Events", value: stats.liveEvents },
          { label: "Pending Approval", value: stats.pendingApprovalEvents },
          { label: "Tickets Sold", value: stats.ticketsSold },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-mist-200 bg-white p-4">
            <p className="text-xs text-ink-500">{s.label}</p>
            <p className="mt-1 font-display text-xl font-semibold text-ink-900">{s.value.toLocaleString("en-IN")}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <p className="text-xs text-ink-500">Total Revenue</p>
          <p className="mt-1 font-display text-xl font-semibold text-ink-900">₹{stats.revenue.toLocaleString("en-IN")}</p>
        </div>
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <p className="text-xs text-ink-500">Company Setup</p>
          <p className="mt-1">
            <Badge tone={org.companySetupCompleted ? "live" : "draft"}>{org.companySetupCompleted ? "Complete" : "Not completed yet"}</Badge>
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-mist-200 bg-white p-5">
        <h2 className="font-display text-base font-semibold text-ink-900">Company Profile</h2>
        <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-ink-500">Contact Person</dt>
            <dd className="text-ink-800">{org.contactName || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Mobile</dt>
            <dd className="text-ink-800">{org.contactMobile || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Email</dt>
            <dd className="text-ink-800">{org.contactEmail || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Business Address</dt>
            <dd className="text-ink-800">
              {[org.businessAddress, org.city, org.state, org.pincode].filter(Boolean).join(", ") || "—"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-mist-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-ink-500" />
          <h2 className="font-display text-base font-semibold text-ink-900">WhatsApp Messaging Rates</h2>
        </div>
        <p className="mt-1 text-xs text-ink-500">
          Overrides the platform default rate (Admin -&gt; Settings) for this organizer&apos;s WhatsApp sends — Marketing
          bills Custom Message, Utility bills Feedback Form invites, Campaign bills the Campaign broadcast feature.
          Leave a field blank to use the platform default instead of a specific rate. Rates here are pre-tax; 18% GST
          is added on top automatically.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:max-w-2xl">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Utility rate override (Feedback invites)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Platform default"
                value={utilityRateInput}
                onChange={(e) => setUtilityRateInput(e.target.value)}
                className="pl-7"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Marketing rate override (Custom Message)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Platform default"
                value={marketingRateInput}
                onChange={(e) => setMarketingRateInput(e.target.value)}
                className="pl-7"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Campaign rate override (Broadcast)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">₹</span>
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Platform default"
                value={broadcastRateInput}
                onChange={(e) => setBroadcastRateInput(e.target.value)}
                className="pl-7"
              />
            </div>
          </div>
        </div>
        {rateError && <p className="mt-3 text-sm text-danger">{rateError}</p>}
        <div className="mt-4 flex items-center gap-3">
          <Button size="sm" loading={rateSaving} onClick={saveWhatsAppRates}>
            <Save className="h-3.5 w-3.5" /> Save
          </Button>
          {rateSaved && (
            <span className="flex items-center gap-1.5 text-sm text-success">
              <Check className="h-4 w-4" /> Saved
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-mist-200 bg-white">
        <div className="border-b border-mist-200 p-4">
          <h2 className="font-display text-base font-semibold text-ink-900">Events ({events.length})</h2>
        </div>
        {events.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-500">No events yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-mist-100">
              {events.map((e) => (
                <tr key={e.id} className="hover:bg-mist-50/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/events/${e.id}`} className="font-medium text-ink-900 hover:text-brand-600">
                      {e.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={e.status === "LIVE" ? "live" : "draft"}>{e.status === "LIVE" ? "Live" : "Draft"}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-500">{APPROVAL_LABEL[e.approvalStatus] ?? e.approvalStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded-xl border border-mist-200 bg-white">
        <div className="border-b border-mist-200 p-4">
          <h2 className="font-display text-base font-semibold text-ink-900">Team ({team.length})</h2>
        </div>
        {team.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-500">No team members yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-mist-100">
              {team.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium text-ink-900">{t.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-500">{t.mobile}</td>
                  <td className="px-4 py-3 text-xs text-ink-500">{t.role.replace(/_/g, " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={suspendModalOpen} onClose={() => setSuspendModalOpen(false)} title="Suspend Event Partner">
        <p className="text-sm text-ink-600">
          {org.name}&apos;s team won&apos;t be able to sign in to the portal while suspended. Choose whether to also stop ticket sales on
          their currently live events.
        </p>
        <div className="mt-4 space-y-2">
          <label className="flex items-start gap-2.5 rounded-lg border border-mist-200 p-3 text-sm">
            <input type="radio" className="mt-0.5" checked={!pauseLiveEvents} onChange={() => setPauseLiveEvents(false)} />
            <span>
              <span className="block font-medium text-ink-800">Suspend Account Only</span>
              <span className="text-xs text-ink-500">Blocks portal access. Any already-live events keep selling tickets.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-lg border border-mist-200 p-3 text-sm">
            <input type="radio" className="mt-0.5" checked={pauseLiveEvents} onChange={() => setPauseLiveEvents(true)} />
            <span>
              <span className="block font-medium text-ink-800">Suspend Account + Pause All Live Events</span>
              <span className="text-xs text-ink-500">Blocks portal access and immediately stops ticket sales on every live event.</span>
            </span>
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setSuspendModalOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={() => setStatus("SUSPENDED", pauseLiveEvents)}>
            Suspend Partner
          </Button>
        </div>
      </Modal>

      <Modal open={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} title="Delete Event Partner">
        <p className="text-sm text-ink-600">
          Permanently delete <span className="font-medium text-ink-800">{org.name}</span>? Their team accounts,
          events, lucky draws and registration forms are <span className="font-medium text-ink-800">not deleted</span> —
          they detach from this partner and remain on the platform. This action cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteModalOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={deletePartner}>
            Delete Partner
          </Button>
        </div>
      </Modal>
    </div>
  );
}
