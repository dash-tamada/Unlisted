"use client";

import { useEffect, useState } from "react";
import { useDebouncedSearch } from "@/lib/use-debounced-search";
import { format } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import {
  Download,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Users,
  Ticket,
  Trophy,
  ClipboardList,
  Contact,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { InlineNameEditor } from "@/components/admin/InlineNameEditor";
import { cn } from "@/lib/cn";

type EventSourceFilter = "ALL" | "SUPER_ADMIN" | "PARTNER";
type Organization = { id: string; name: string };
type Campaign = { id: string; name: string; code: string; organizationId: string | null };

type CustomerRow = {
  mobile: string;
  name: string;
  email: string | null;
  bookingsCount: number;
  competitionsCount: number;
  walkInsCount: number;
  companyDataCount: number;
  totalActivity: number;
  nameIsManual: boolean;
  distinctEvents: number;
  firstSeenAt: string;
  lastActivityAt: string;
  sources: ("BOOKING" | "COMPETITION" | "WALK_IN" | "COMPANY_DATA")[];
  /** Distinct Source Name values behind this customer's Company Data rows —
   *  see lib/customer-master.ts. Empty when companyDataCount is 0, or the
   *  rows predate the Source Name field. */
  companyDataSourceNames: string[];
};

const PAGE_SIZE = 50;

type Filters = {
  eventSource: EventSourceFilter;
  organizationId: string;
  campaignId: string;
  dateFrom: string;
  dateTo: string;
  q: string;
  sort: "recent" | "active";
  sourceName: string;
};

const EMPTY_FILTERS: Filters = {
  eventSource: "ALL",
  organizationId: "",
  campaignId: "",
  dateFrom: "",
  dateTo: "",
  q: "",
  sort: "recent",
  sourceName: "",
};

function filtersFromSearch(search: string): Filters {
  const params = new URLSearchParams(search);
  const eventSourceRaw = params.get("eventSource");
  return {
    eventSource: eventSourceRaw === "SUPER_ADMIN" || eventSourceRaw === "PARTNER" ? eventSourceRaw : "ALL",
    organizationId: params.get("organizationId") || "",
    campaignId: params.get("campaignId") || "",
    dateFrom: params.get("dateFrom") || "",
    dateTo: params.get("dateTo") || "",
    q: params.get("q") || "",
    sort: params.get("sort") === "active" ? "active" : "recent",
    sourceName: params.get("sourceName") || "",
  };
}

function buildQuery(filters: Filters, page: number, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  if (filters.eventSource !== "ALL") params.set("eventSource", filters.eventSource);
  if (filters.organizationId) params.set("organizationId", filters.organizationId);
  if (filters.campaignId) params.set("campaignId", filters.campaignId);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.q) params.set("q", filters.q);
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (filters.sourceName) params.set("sourceName", filters.sourceName);
  if (page > 1) params.set("page", String(page));
  if (extra) Object.entries(extra).forEach(([k, v]) => params.set(k, v));
  return params.toString();
}

const SOURCE_META: Record<CustomerRow["sources"][number], { label: string; icon: typeof Ticket }> = {
  BOOKING: { label: "Booking", icon: Ticket },
  COMPETITION: { label: "Competition", icon: Trophy },
  WALK_IN: { label: "Walk-in", icon: ClipboardList },
  COMPANY_DATA: { label: "Company Data", icon: Contact },
};

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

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

type ActivityDetail = {
  mobile: string;
  name: string;
  email: string | null;
  bookings: {
    id: string;
    eventName: string;
    eventCode: string;
    ticketTypeName: string;
    quantity: number;
    totalPaise: number;
    status: string;
    createdAt: string;
    paidAt: string | null;
  }[];
  competitions: {
    id: string;
    eventName: string;
    eventCode: string;
    competitionType: string | null;
    status: string;
    createdAt: string;
  }[];
  walkIns: {
    id: string;
    eventName: string;
    eventCode: string;
    notes: string | null;
    collectedByName: string | null;
    createdAt: string;
  }[];
  companyData: {
    id: string;
    eventName: string | null;
    sourceName: string | null;
    notes: string | null;
    createdAt: string;
  }[];
};

/**
 * Activity popup opened by clicking a Customer Master row's Activity cell —
 * every event/ticket/entry/walk-in/Company Data row for that one customer,
 * with a Download button. Built as a bespoke wide modal (max-w-4xl, its own
 * scroll region) rather than reusing components/ui/Modal.tsx, which is
 * max-w-md and too narrow for this tabular content — kept local to this
 * page so other Modal call sites are untouched.
 */
function CustomerActivityModal({ mobile, onClose }: { mobile: string; onClose: () => void }) {
  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/master-data/customers/${encodeURIComponent(mobile)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(data?.error || `Could not load this customer's activity (HTTP ${res.status}).`);
          return;
        }
        setDetail(data.customer);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this customer's activity — check your connection and try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mobile]);

  const exportHref = (fmt: "csv" | "xlsx") => `/api/admin/master-data/customers/${encodeURIComponent(mobile)}/export?format=${fmt}`;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-ink-950/40 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl2 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-mist-200 px-6 py-4">
            <div>
              <h3 className="font-display text-base font-semibold text-ink-900">{detail?.name || "Customer Activity"}</h3>
              <p className="text-xs text-ink-500">
                {mobile}
                {detail?.email ? ` · ${detail.email}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {detail && (
                <>
                  <a href={exportHref("csv")}>
                    <Button variant="secondary" size="sm">
                      <Download className="h-3.5 w-3.5" /> CSV
                    </Button>
                  </a>
                  <a href={exportHref("xlsx")}>
                    <Button variant="secondary" size="sm">
                      <Download className="h-3.5 w-3.5" /> Excel
                    </Button>
                  </a>
                </>
              )}
              <button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 hover:bg-mist-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto px-6 py-4">
            {loading ? (
              <p className="py-8 text-center text-xs text-ink-500">Loading…</p>
            ) : error ? (
              <p className="py-8 text-center text-xs text-danger">{error}</p>
            ) : !detail ? null : (
              <div className="space-y-6">
                {detail.bookings.length > 0 && (
                  <section>
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      <Ticket className="h-3.5 w-3.5" /> Bookings &amp; Tickets Purchased ({detail.bookings.length})
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-mist-200">
                      <table className="w-full min-w-[640px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                            <th className="px-3 py-2 font-medium">Event</th>
                            <th className="px-3 py-2 font-medium">Ticket Type</th>
                            <th className="px-3 py-2 font-medium">Qty</th>
                            <th className="px-3 py-2 font-medium">Amount</th>
                            <th className="px-3 py-2 font-medium">Status</th>
                            <th className="px-3 py-2 font-medium">Booked At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.bookings.map((b) => {
                            const meta = STATUS_META[b.status] || { label: b.status, tone: "neutral" as const };
                            return (
                              <tr key={b.id} className="border-b border-mist-100 last:border-0">
                                <td className="px-3 py-2 text-ink-900">
                                  {b.eventName}
                                  <span className="ml-1 text-ink-400">({b.eventCode})</span>
                                </td>
                                <td className="px-3 py-2 text-ink-600">{b.ticketTypeName}</td>
                                <td className="px-3 py-2 text-ink-600">{b.quantity}</td>
                                <td className="px-3 py-2 text-ink-600">₹{rupees(b.totalPaise)}</td>
                                <td className="px-3 py-2">
                                  <Badge tone={meta.tone}>{meta.label}</Badge>
                                </td>
                                <td className="px-3 py-2 text-ink-600">{format(new Date(b.createdAt), "dd MMM yyyy, HH:mm")}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {detail.competitions.length > 0 && (
                  <section>
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      <Trophy className="h-3.5 w-3.5" /> Competition Entries ({detail.competitions.length})
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-mist-200">
                      <table className="w-full min-w-[480px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                            <th className="px-3 py-2 font-medium">Event</th>
                            <th className="px-3 py-2 font-medium">Type</th>
                            <th className="px-3 py-2 font-medium">Status</th>
                            <th className="px-3 py-2 font-medium">Entered At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.competitions.map((c) => (
                            <tr key={c.id} className="border-b border-mist-100 last:border-0">
                              <td className="px-3 py-2 text-ink-900">
                                {c.eventName}
                                <span className="ml-1 text-ink-400">({c.eventCode})</span>
                              </td>
                              <td className="px-3 py-2 text-ink-600">{c.competitionType || "—"}</td>
                              <td className="px-3 py-2 text-ink-600">{c.status}</td>
                              <td className="px-3 py-2 text-ink-600">{format(new Date(c.createdAt), "dd MMM yyyy, HH:mm")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {detail.walkIns.length > 0 && (
                  <section>
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      <ClipboardList className="h-3.5 w-3.5" /> Walk-ins ({detail.walkIns.length})
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-mist-200">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                            <th className="px-3 py-2 font-medium">Event</th>
                            <th className="px-3 py-2 font-medium">Notes</th>
                            <th className="px-3 py-2 font-medium">Collected By</th>
                            <th className="px-3 py-2 font-medium">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.walkIns.map((w) => (
                            <tr key={w.id} className="border-b border-mist-100 last:border-0">
                              <td className="px-3 py-2 text-ink-900">
                                {w.eventName}
                                <span className="ml-1 text-ink-400">({w.eventCode})</span>
                              </td>
                              <td className="px-3 py-2 text-ink-600">{w.notes || "—"}</td>
                              <td className="px-3 py-2 text-ink-600">{w.collectedByName || "—"}</td>
                              <td className="px-3 py-2 text-ink-600">{format(new Date(w.createdAt), "dd MMM yyyy, HH:mm")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {detail.companyData.length > 0 && (
                  <section>
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      <Contact className="h-3.5 w-3.5" /> Company Data ({detail.companyData.length})
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-mist-200">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                            <th className="px-3 py-2 font-medium">Event</th>
                            <th className="px-3 py-2 font-medium">Source Name</th>
                            <th className="px-3 py-2 font-medium">Notes</th>
                            <th className="px-3 py-2 font-medium">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.companyData.map((c) => (
                            <tr key={c.id} className="border-b border-mist-100 last:border-0">
                              <td className="px-3 py-2 text-ink-900">{c.eventName || "—"}</td>
                              <td className="px-3 py-2 text-ink-600">
                                {c.sourceName ? <Badge tone="draft">{c.sourceName}</Badge> : "—"}
                              </td>
                              <td className="px-3 py-2 text-ink-600">{c.notes || "—"}</td>
                              <td className="px-3 py-2 text-ink-600">{format(new Date(c.createdAt), "dd MMM yyyy, HH:mm")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default function MasterDataCustomersPage() {
  // Same window.location-based read (not useSearchParams) as the other
  // three Master Data tabs, for the same Suspense-boundary reason.
  const [ready, setReady] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);

  // Debounced search — see useDebouncedSearch. Was one server request per
  // keystroke (measured: 5 chars = 5 requests, ~430ms each).
  const [searchText, setSearchText] = useDebouncedSearch(filters.q, (q) => updateFilters({ q }));

  // Which customer's Activity popup is open, if any — holds the mobile
  // number, which is all CustomerActivityModal needs to fetch its own data.
  const [activityMobile, setActivityMobile] = useState<string | null>(null);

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

  const [result, setResult] = useState<{
    customers: CustomerRow[];
    total: number;
    totalBookings: number;
    totalCompetitions: number;
    totalWalkIns: number;
    sourceNames: string[];
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Bumped after an inline name edit so the row re-reads from the server
  // rather than trusting local state.
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const query = buildQuery(filters, page, { pageSize: String(PAGE_SIZE) });
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);

    setLoading(true);
    setLoadError(null);
    fetch(`/api/admin/master-data/customers?${query}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setLoadError(data?.error || `Could not load customers (HTTP ${res.status}).`);
          setResult(null);
          return;
        }
        setResult(data);
      })
      .catch(() => setLoadError("Could not load customers — check your connection and try again."))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filters, page, refreshKey]);

  function updateFilters(patch: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }

  const visibleCampaigns = (() => {
    if (!campaigns) return [];
    if (filters.eventSource === "SUPER_ADMIN") return campaigns.filter((c) => !c.organizationId);
    if (filters.eventSource === "PARTNER") {
      return filters.organizationId ? campaigns.filter((c) => c.organizationId === filters.organizationId) : campaigns.filter((c) => c.organizationId);
    }
    return campaigns;
  })();

  const exportQuery = buildQuery(filters, 1);
  const totalPages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Customers (filtered)" value={result?.total ?? 0} icon={Users} accent="brand" />
        <StatCard label="Bookings" value={result?.totalBookings ?? 0} icon={Ticket} accent="gold" />
        <StatCard label="Competition Entries" value={result?.totalCompetitions ?? 0} icon={Trophy} accent="success" />
        <StatCard label="Walk-ins" value={result?.totalWalkIns ?? 0} icon={ClipboardList} accent="ink" />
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
            value={filters.sourceName}
            onChange={(e) => updateFilters({ sourceName: e.target.value })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          >
            <option value="">Every Source Name</option>
            {(result?.sourceNames || []).map((sn) => (
              <option key={sn} value={sn}>
                {sn}
              </option>
            ))}
          </select>

          <select
            value={filters.sort}
            onChange={(e) => updateFilters({ sort: e.target.value === "active" ? "active" : "recent" })}
            className="rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
          >
            <option value="recent">Most Recent Activity</option>
            <option value="active">Most Total Activity</option>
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
              placeholder="Search name or mobile"
              className="pl-10"
            />
          </div>

          <Button variant="ghost" size="sm" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>

          <a href={`/api/admin/master-data/customers/export?${exportQuery}${exportQuery ? "&" : ""}format=csv`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
          <a href={`/api/admin/master-data/customers/export?${exportQuery}${exportQuery ? "&" : ""}format=xlsx`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
        </div>
      </div>

      <p className="text-xs text-ink-400">
        Walk-ins already count toward each customer's activity below, even though the standalone Walk-ins tab is still coming — this
        tab pulls straight from the same underlying data. Click a customer's Activity cell to see their full event and ticket history.
      </p>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-5 py-3 font-medium">Customer</th>
              <th className="px-3 py-3 font-medium">Activity</th>
              <th className="px-3 py-3 font-medium">Events</th>
              <th className="px-3 py-3 font-medium">First Seen</th>
              <th className="px-3 py-3 font-medium">Last Activity</th>
            </tr>
          </thead>
          <tbody>
            {loadError ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-danger">
                  {loadError}
                </td>
              </tr>
            ) : loading || !result ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-ink-500">
                  Loading…
                </td>
              </tr>
            ) : result.customers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-ink-500">
                  No customers match these filters.
                </td>
              </tr>
            ) : (
              result.customers.map((c) => (
                <tr key={c.mobile} className="border-b border-mist-100 last:border-0">
                  <td className="px-5 py-3">
                    <InlineNameEditor
                      value={c.name}
                      note={c.nameIsManual ? "edited" : undefined}
                      onSave={async (name) => {
                        const res = await fetch("/api/admin/master-data/customers/name", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ mobile: c.mobile, name }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) return data.error || "Could not save.";
                        setRefreshKey((k) => k + 1);
                      }}
                    />
                    <p className="text-[11px] text-ink-500">
                      {c.mobile}
                      {c.email ? ` · ${c.email}` : ""}
                    </p>
                  </td>
                  <td
                    className="cursor-pointer px-3 py-3 transition-colors hover:bg-mist-50"
                    onClick={() => setActivityMobile(c.mobile)}
                    title="View full event and ticket activity"
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {c.bookingsCount > 0 && <Badge tone="live">{c.bookingsCount} booking{c.bookingsCount === 1 ? "" : "s"}</Badge>}
                      {c.competitionsCount > 0 && <Badge tone="gold">{c.competitionsCount} entr{c.competitionsCount === 1 ? "y" : "ies"}</Badge>}
                      {c.walkInsCount > 0 && <Badge tone="neutral">{c.walkInsCount} walk-in{c.walkInsCount === 1 ? "" : "s"}</Badge>}
                      {c.companyDataCount > 0 &&
                        (c.companyDataSourceNames.length > 0 ? (
                          c.companyDataSourceNames.map((sn) => (
                            <Badge key={sn} tone="draft">
                              {sn}
                            </Badge>
                          ))
                        ) : (
                          <Badge tone="draft">company data</Badge>
                        ))}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-ink-600">{c.distinctEvents}</td>
                  <td className="px-3 py-3 text-ink-600">{format(new Date(c.firstSeenAt), "dd MMM yyyy")}</td>
                  <td className="px-3 py-3 text-ink-600">{format(new Date(c.lastActivityAt), "dd MMM yyyy, HH:mm")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {result && result.total > 0 && (
        <div className="flex items-center justify-between text-sm text-ink-600">
          <p>
            Page {page} of {totalPages} · {result.total.toLocaleString()} customer{result.total === 1 ? "" : "s"}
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

      {activityMobile && <CustomerActivityModal mobile={activityMobile} onClose={() => setActivityMobile(null)} />}
    </div>
  );
}
