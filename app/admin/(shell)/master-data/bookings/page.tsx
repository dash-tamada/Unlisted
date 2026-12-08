"use client";

import { useEffect, useMemo, useState } from "react";
import { useDebouncedSearch } from "@/lib/use-debounced-search";
import { format } from "date-fns";
import { Download, Search, RotateCcw, ChevronLeft, ChevronRight, Ticket, IndianRupee } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { cn } from "@/lib/cn";

type EventSourceFilter = "ALL" | "SUPER_ADMIN" | "PARTNER";

type Organization = { id: string; name: string };
type Campaign = { id: string; name: string; code: string; organizationId: string | null };

type Booking = {
  id: string;
  eventId: string;
  eventName: string;
  eventCode: string;
  eventSourceLabel: string;
  eventSource: { kind: "SUPER_ADMIN" } | { kind: "EVENT_PARTNER"; organizationId: string; organizationName: string };
  buyerName: string;
  buyerMobile: string;
  buyerEmail: string | null;
  ticketTypeName: string;
  quantity: number;
  totalPaise: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  createdBy: string;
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

const PAGE_SIZE = 50;

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type Filters = {
  eventSource: EventSourceFilter;
  organizationId: string;
  campaignId: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  q: string;
};

const EMPTY_FILTERS: Filters = { eventSource: "ALL", organizationId: "", campaignId: "", status: "", dateFrom: "", dateTo: "", q: "" };

function filtersFromSearch(search: string): Filters {
  const params = new URLSearchParams(search);
  const eventSourceRaw = params.get("eventSource");
  return {
    eventSource: eventSourceRaw === "SUPER_ADMIN" || eventSourceRaw === "PARTNER" ? eventSourceRaw : "ALL",
    organizationId: params.get("organizationId") || "",
    campaignId: params.get("campaignId") || "",
    status: params.get("status") || "",
    dateFrom: params.get("dateFrom") || "",
    dateTo: params.get("dateTo") || "",
    q: params.get("q") || "",
  };
}

function buildQuery(filters: Filters, page: number, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  if (filters.eventSource !== "ALL") params.set("eventSource", filters.eventSource);
  if (filters.organizationId) params.set("organizationId", filters.organizationId);
  if (filters.campaignId) params.set("campaignId", filters.campaignId);
  if (filters.status) params.set("status", filters.status);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.q) params.set("q", filters.q);
  if (page > 1) params.set("page", String(page));
  if (extra) Object.entries(extra).forEach(([k, v]) => params.set(k, v));
  return params.toString();
}

export default function MasterDataBookingsPage() {
  // Read from window.location rather than next/navigation's useSearchParams,
  // which would force this page behind a <Suspense> boundary at build time
  // — same reasoning app/admin/(shell)/events/page.tsx already documents
  // for its own organizationId param.
  const [ready, setReady] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchText, setSearchText] = useDebouncedSearch(filters.q, (q) => updateFilters({ q }));
  const [page, setPage] = useState(1);

  useEffect(() => {
    const initial = filtersFromSearch(window.location.search);
    setFilters(initial);
    const initialPage = parseInt(new URLSearchParams(window.location.search).get("page") || "1", 10);
    setPage(Number.isFinite(initialPage) && initialPage > 0 ? initialPage : 1);
    setReady(true);
  }, []);

  const [organizations, setOrganizations] = useState<Organization[] | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  useEffect(() => {
    fetch("/api/organizations")
      .then((res) => res.json())
      .then((data) => setOrganizations(data.organizations || []))
      .catch(() => setOrganizations([]));
    fetch("/api/campaigns")
      .then((res) => res.json())
      .then((data) => setCampaigns(data.campaigns || []))
      .catch(() => setCampaigns([]));
  }, []);

  const [result, setResult] = useState<{ bookings: Booking[]; total: number; totalPaise: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const query = buildQuery(filters, page, { pageSize: String(PAGE_SIZE) });
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);

    setLoading(true);
    setLoadError(null);
    fetch(`/api/admin/master-data/bookings?${query}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setLoadError(data?.error || `Could not load bookings (HTTP ${res.status}).`);
          setResult(null);
          return;
        }
        setResult(data);
      })
      .catch(() => setLoadError("Could not load bookings — check your connection and try again."))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filters, page]);

  const visibleCampaigns = useMemo(() => {
    if (!campaigns) return [];
    if (filters.eventSource === "SUPER_ADMIN") return campaigns.filter((c) => !c.organizationId);
    if (filters.eventSource === "PARTNER") {
      return filters.organizationId ? campaigns.filter((c) => c.organizationId === filters.organizationId) : campaigns.filter((c) => c.organizationId);
    }
    return campaigns;
  }, [campaigns, filters.eventSource, filters.organizationId]);

  function updateFilters(patch: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }

  const exportQuery = buildQuery(filters, 1);
  const totalPages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:max-w-md">
        <StatCard label="Bookings (filtered)" value={result?.total ?? 0} icon={Ticket} accent="brand" />
        <StatCard label="Revenue (filtered)" value={Math.round((result?.totalPaise ?? 0) / 100)} icon={IndianRupee} accent="success" prefix="₹" />
      </div>

      <div className="space-y-3 rounded-xl2 border border-mist-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-mist-200 p-1">
            {(["ALL", "SUPER_ADMIN", "PARTNER"] as EventSourceFilter[]).map((opt) => (
              <button
                key={opt}
                onClick={() => updateFilters({ eventSource: opt, organizationId: opt === "PARTNER" ? filters.organizationId : "", campaignId: "" })}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  filters.eventSource === opt ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-mist-100"
                )}
              >
                {opt === "ALL" ? "All Sources" : opt === "SUPER_ADMIN" ? "Super Admin" : "Event Partner"}
              </button>
            ))}
          </div>

          {filters.eventSource === "PARTNER" && (
            <select
              value={filters.organizationId}
              onChange={(e) => updateFilters({ organizationId: e.target.value, campaignId: "" })}
              className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
            >
              <option value="">Every Event Partner</option>
              {(organizations || []).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={filters.campaignId}
            onChange={(e) => updateFilters({ campaignId: e.target.value })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          >
            <option value="">Every Event</option>
            {visibleCampaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => updateFilters({ status: e.target.value })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          >
            <option value="">Every Status</option>
            {Object.entries(STATUS_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => updateFilters({ dateFrom: e.target.value })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          />
          <span className="text-xs text-ink-400">to</span>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) => updateFilters({ dateTo: e.target.value })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          />

          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search name, mobile, email, or booking ID"
              className="pl-10"
            />
          </div>

          <Button variant="ghost" size="sm" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>

          <a href={`/api/admin/master-data/bookings/export?${exportQuery}${exportQuery ? "&" : ""}format=csv`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
          <a href={`/api/admin/master-data/bookings/export?${exportQuery}${exportQuery ? "&" : ""}format=xlsx`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-5 py-3 font-medium">Event</th>
              <th className="px-3 py-3 font-medium">Source</th>
              <th className="px-3 py-3 font-medium">Buyer</th>
              <th className="px-3 py-3 font-medium">Ticket</th>
              <th className="px-3 py-3 font-medium">Amount</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Booked At</th>
              <th className="px-3 py-3 font-medium">Created By</th>
            </tr>
          </thead>
          <tbody>
            {loadError ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-xs text-danger">
                  {loadError}
                </td>
              </tr>
            ) : loading || !result ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-xs text-ink-500">
                  Loading…
                </td>
              </tr>
            ) : result.bookings.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-xs text-ink-500">
                  No bookings match these filters.
                </td>
              </tr>
            ) : (
              result.bookings.map((b) => {
                const meta = STATUS_META[b.status] || { label: b.status, tone: "neutral" as const };
                return (
                  <tr key={b.id} className="border-b border-mist-100 last:border-0">
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink-900">{b.eventName}</p>
                      <p className="text-[11px] text-ink-400">{b.eventCode}</p>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={b.eventSource.kind === "SUPER_ADMIN" ? "gold" : "neutral"}>{b.eventSourceLabel}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-ink-900">{b.buyerName}</p>
                      <p className="text-[11px] text-ink-500">{b.buyerMobile}</p>
                    </td>
                    <td className="px-3 py-3 text-ink-600">
                      {b.ticketTypeName} <span className="text-ink-400">× {b.quantity}</span>
                    </td>
                    <td className="px-3 py-3 font-mono text-ink-600">₹{rupees(b.totalPaise)}</td>
                    <td className="px-3 py-3">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(b.createdAt), "dd MMM yyyy, HH:mm")}</td>
                    <td className="px-3 py-3 text-ink-500">{b.createdBy}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {result && result.total > 0 && (
        <div className="flex items-center justify-between text-sm text-ink-600">
          <p>
            Page {page} of {totalPages} · {result.total.toLocaleString()} booking{result.total === 1 ? "" : "s"}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
