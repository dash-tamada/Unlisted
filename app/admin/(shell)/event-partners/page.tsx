"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

type Partner = {
  id: string;
  name: string;
  contactName: string | null;
  contactMobile: string | null;
  contactEmail: string | null;
  city: string | null;
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  companySetupCompleted: boolean;
  totalEvents: number;
  liveEvents: number;
  pendingApprovalEvents: number;
  teamCount: number;
  revenue: number;
  createdAt: string;
};

const STATUS_TONE: Record<string, "live" | "gold" | "danger"> = {
  ACTIVE: "live",
  SUSPENDED: "gold",
  DISABLED: "danger",
};

export default function EventPartnersPage() {
  const [partners, setPartners] = useState<Partner[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/organizations")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) {
          setError(d.error);
          setPartners([]);
        } else {
          setPartners(d.organizations || []);
        }
      })
      .catch(() => {
        setError("Could not load Event Partners.");
        setPartners([]);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!partners) return [];
    const q = query.trim().toLowerCase();
    if (!q) return partners;
    return partners.filter((p) => p.name.toLowerCase().includes(q) || (p.contactName || "").toLowerCase().includes(q));
  }, [partners, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Event Partners</h1>
          <p className="mt-1 text-sm text-ink-500">Every company running events on the platform, with their events, sales, and account status.</p>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search partners…"
          className="h-10 w-full rounded-lg border border-mist-200 bg-white px-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:w-64"
        />
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {partners === null ? (
        <p className="py-16 text-center text-sm text-ink-500">Loading partners…</p>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-mist-300 py-16 text-center">
          <Building2 className="h-6 w-6 text-ink-300" />
          <p className="text-sm text-ink-500">No Event Partners yet. Create one from the Users page.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-mist-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist-200 text-xs font-medium uppercase tracking-wide text-ink-400">
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Setup</th>
                <th className="px-4 py-3">Events</th>
                <th className="px-4 py-3">Pending</th>
                <th className="px-4 py-3">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-100">
              {filtered.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-mist-50/60">
                  <td className="px-4 py-3.5">
                    <Link href={`/admin/event-partners/${p.id}`} className="font-medium text-ink-900 hover:text-brand-600">
                      {p.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-ink-500">{p.city || "—"}</p>
                  </td>
                  <td className="px-4 py-3.5 text-ink-600">
                    {p.contactName || "—"}
                    <p className="mt-0.5 text-xs text-ink-500">{p.contactMobile || p.contactEmail || ""}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={STATUS_TONE[p.status] ?? "draft"}>{p.status.charAt(0) + p.status.slice(1).toLowerCase()}</Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={p.companySetupCompleted ? "live" : "draft"}>{p.companySetupCompleted ? "Complete" : "Pending"}</Badge>
                  </td>
                  <td className="px-4 py-3.5 text-ink-600">
                    {p.totalEvents} <span className="text-ink-400">({p.liveEvents} live)</span>
                  </td>
                  <td className="px-4 py-3.5 text-ink-600">{p.pendingApprovalEvents > 0 ? <span className="font-medium text-gold-600">{p.pendingApprovalEvents}</span> : "—"}</td>
                  <td className="px-4 py-3.5 text-ink-600">₹{p.revenue.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
