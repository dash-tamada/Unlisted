"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedSearch } from "@/lib/use-debounced-search";
import { format } from "date-fns";
import {
  Download,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  UploadCloud,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { cn } from "@/lib/cn";

type EventSourceFilter = "ALL" | "SUPER_ADMIN" | "PARTNER";

type Organization = { id: string; name: string };
type Campaign = { id: string; name: string; code: string; organizationId: string | null };

type WalkIn = {
  id: string;
  eventId: string;
  eventName: string;
  eventCode: string;
  eventSourceLabel: string;
  eventSource: { kind: "SUPER_ADMIN" } | { kind: "EVENT_PARTNER"; organizationId: string; organizationName: string };
  fullName: string;
  mobile: string;
  notes: string | null;
  createdBy: string;
  isBulkImported: boolean;
  createdAt: string;
};

const PAGE_SIZE = 50;

type Filters = {
  eventSource: EventSourceFilter;
  organizationId: string;
  campaignId: string;
  dateFrom: string;
  dateTo: string;
  q: string;
};

const EMPTY_FILTERS: Filters = { eventSource: "ALL", organizationId: "", campaignId: "", dateFrom: "", dateTo: "", q: "" };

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
  if (page > 1) params.set("page", String(page));
  if (extra) Object.entries(extra).forEach(([k, v]) => params.set(k, v));
  return params.toString();
}

export default function MasterDataWalkInsPage() {
  // Read from window.location rather than next/navigation's useSearchParams
  // — same Suspense-boundary reasoning as the other three Master Data tabs.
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

  const [result, setResult] = useState<{ walkIns: WalkIn[]; total: number; totalImported: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const query = buildQuery(filters, page, { pageSize: String(PAGE_SIZE) });
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);

    setLoading(true);
    setLoadError(null);
    fetch(`/api/admin/master-data/walkins?${query}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setLoadError(data?.error || `Could not load walk-ins (HTTP ${res.status}).`);
          setResult(null);
          return;
        }
        setResult(data);
      })
      .catch(() => setLoadError("Could not load walk-ins — check your connection and try again."))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filters, page, refreshKey]);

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
        <StatCard label="Walk-ins (filtered)" value={result?.total ?? 0} icon={ClipboardList} accent="brand" />
        <StatCard label="From Bulk Import" value={result?.totalImported ?? 0} icon={UploadCloud} accent="gold" />
      </div>

      <WalkInImportPanel campaigns={campaigns || []} onImported={() => setRefreshKey((k) => k + 1)} />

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

          <a href={`/api/admin/master-data/walkins/export?${exportQuery}${exportQuery ? "&" : ""}format=csv`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
          <a href={`/api/admin/master-data/walkins/export?${exportQuery}${exportQuery ? "&" : ""}format=xlsx`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </a>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="px-5 py-3 font-medium">Event</th>
              <th className="px-3 py-3 font-medium">Source</th>
              <th className="px-3 py-3 font-medium">Guest</th>
              <th className="px-3 py-3 font-medium">Notes</th>
              <th className="px-3 py-3 font-medium">Collected At</th>
              <th className="px-3 py-3 font-medium">Created By</th>
            </tr>
          </thead>
          <tbody>
            {loadError ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-xs text-danger">
                  {loadError}
                </td>
              </tr>
            ) : loading || !result ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-xs text-ink-500">
                  Loading…
                </td>
              </tr>
            ) : result.walkIns.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-xs text-ink-500">
                  No walk-ins match these filters.
                </td>
              </tr>
            ) : (
              result.walkIns.map((w) => (
                <tr key={w.id} className="border-b border-mist-100 last:border-0">
                  <td className="px-5 py-3">
                    <p className="font-medium text-ink-900">{w.eventName}</p>
                    <p className="text-[11px] text-ink-400">{w.eventCode}</p>
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={w.eventSource.kind === "SUPER_ADMIN" ? "gold" : "neutral"}>{w.eventSourceLabel}</Badge>
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-ink-900">{w.fullName}</p>
                    <p className="text-[11px] text-ink-500">{w.mobile}</p>
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-3 text-ink-600">{w.notes || "—"}</td>
                  <td className="px-3 py-3 text-ink-600">{format(new Date(w.createdAt), "dd MMM yyyy, HH:mm")}</td>
                  <td className="px-3 py-3 text-ink-500">
                    <span>{w.createdBy}</span>
                    {w.isBulkImported && (
                      <span className="ml-1.5 inline-block">
                        <Badge tone="neutral">Imported</Badge>
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {result && result.total > 0 && (
        <div className="flex items-center justify-between text-sm text-ink-600">
          <p>
            Page {page} of {totalPages} · {result.total.toLocaleString()} walk-in{result.total === 1 ? "" : "s"}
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

// Sentinel value for the "Company Data" option in the event picker below —
// never a real campaignId (cuids never start with "__"), so it can't
// collide with an actual event. Selecting it switches the whole panel
// (sample template, column hint, and the upload target itself) over to the
// CompanyContact import path, which has no Campaign relation at all.
const COMPANY_DATA_VALUE = "__COMPANY_DATA__";

/**
 * Collapsible "Import Existing Data" panel. Two upload targets, chosen via
 * the same event picker:
 *  - A real event selected -> digitizes an offline/pre-platform guest list
 *    into WalkIn rows for that event (lib/walkin-import.ts).
 *  - "Company Data" selected -> a general contact list with no event tie
 *    at all, into CompanyContact (lib/company-contact-import.ts) — each
 *    row can optionally note its own event as free text instead.
 * Same click-to-upload/validate/success-state UX as
 * components/campaign-wizard/QuizUploadStep.tsx either way.
 *
 * "Source Name" only appears once "Company Data" is picked, and is
 * required there — it records where the list itself came from (e.g. "Old
 * Paper Register", "Instagram DMs"), typed once for the whole file. A row's
 * own "Source Name" column in the sheet, if present, overrides it for that
 * row only. The regular per-event Walk-ins import never asks for it.
 */
function WalkInImportPanel({ campaigns, onImported }: { campaigns: Campaign[]; onImported: () => void }) {
  const [open, setOpen] = useState(false);
  const [campaignId, setCampaignId] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCompanyData = campaignId === COMPANY_DATA_VALUE;

  async function handleFile(file: File) {
    setErrors(null);
    setSuccessCount(null);

    if (!campaignId) {
      setErrors(["Choose which event this list belongs to (or \"Company Data\") before uploading."]);
      return;
    }
    if (isCompanyData && !sourceName.trim()) {
      setErrors(["Enter a Source Name for this Company Data import."]);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".csv") && !lower.endsWith(".xls")) {
      setErrors(["File must be .xlsx or .csv"]);
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    if (!isCompanyData) formData.append("campaignId", campaignId);
    if (isCompanyData) formData.append("sourceName", sourceName.trim());
    const endpoint = isCompanyData
      ? "/api/admin/master-data/company-contacts/import"
      : "/api/admin/master-data/walkins/import";
    try {
      const res = await fetch(endpoint, { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(data.details || [data.error || "Upload failed."]);
        return;
      }
      setSuccessCount(data.count);
      setFileName(file.name);
      // A walk-in import lands in the table on this page, so refresh it.
      // A Company Data import lands in its own tab — say so, since the
      // table below will (correctly) not change.
      if (!isCompanyData) onImported();
    } catch {
      setErrors(["Upload failed — check your connection and try again."]);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-ink-900">
          <UploadCloud className="h-4 w-4 text-brand-600" /> Import Existing Data
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-ink-400" /> : <ChevronDown className="h-4 w-4 text-ink-400" />}
      </button>

      {open && (
        <div className="border-t border-mist-200 p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm text-ink-500">
                Already have a guest list from before this platform — paper register, an old spreadsheet? Upload it here as
                Excel or CSV. Pick a specific event below to fold it into that event's Walk-ins and Customer Master, or
                pick "Company Data" for a general contact list with no specific event — that's stored separately and each
                row can optionally note its own event instead. Either way this only adds rows — new walk-ins collected
                live at the desk are unaffected.
              </p>
            </div>
            <a
              href={isCompanyData ? "/api/admin/master-data/company-contacts/import/sample" : "/api/admin/master-data/walkins/import/sample"}
              className="flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-mist-200 bg-white px-3.5 py-2 text-xs font-medium text-ink-700 hover:border-brand-300 hover:text-brand-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5" /> Sample Template
            </a>
          </div>

          <div className="mt-3 rounded-xl bg-mist-50 px-4 py-3 font-mono text-[11px] text-ink-500 overflow-x-auto whitespace-nowrap">
            {isCompanyData
              ? "Name | Contact | Age (optional) | Gender (optional) | Date (optional, YYYY-MM-DD) | Event Name (optional) | Source Name (optional, overrides the field below per row)"
              : "Full Name | Mobile Number | Notes (optional) | Collected By (optional) | Date (optional, YYYY-MM-DD)"}
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="w-full max-w-sm">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Which event does this list belong to?</label>
              <select
                value={campaignId}
                onChange={(e) => {
                  setCampaignId(e.target.value);
                  setErrors(null);
                  setSuccessCount(null);
                }}
                className="w-full rounded-xl border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900"
              >
                <option value="">Choose an event…</option>
                <option value={COMPANY_DATA_VALUE}>— Company Data (no specific event) —</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {isCompanyData && (
              <div className="w-full max-w-sm">
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Source Name</label>
                <Input
                  value={sourceName}
                  onChange={(e) => {
                    setSourceName(e.target.value);
                    setErrors(null);
                  }}
                  placeholder="Enter Source Name"
                  required
                />
                <p className="mt-1 text-[11px] text-ink-400">
                  Required for Company Data — e.g. "Old Paper Register" or "Instagram DMs". Applied to every row in
                  this file; a row's own Source Name column, if the sheet has one, overrides this for that row.
                </p>
              </div>
            )}
          </div>

          <div
            onClick={() => inputRef.current?.click()}
            className="mt-4 flex min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-ink-500">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="text-sm">Validating & importing…</span>
              </div>
            ) : successCount !== null && !errors ? (
              <div className="flex flex-col items-center gap-1.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
                  <CheckCircle2 className="h-5.5 w-5.5" />
                </div>
                <p className="text-sm font-medium text-ink-900">
                  {successCount} {isCompanyData ? "contact" : "walk-in"}
                  {successCount === 1 ? "" : "s"} imported
                </p>
                {fileName && <p className="text-xs text-ink-500">{fileName}</p>}
                {isCompanyData && (
                  <a
                    href="/admin/master-data/company-data"
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    View them in Company Data →
                  </a>
                )}
                <p className="text-xs text-ink-500">Click to import another file</p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-soft">
                  <FileSpreadsheet className="h-5.5 w-5.5 text-ink-500" />
                </div>
                <p className="text-sm font-medium text-ink-700">Click to upload .xlsx or .csv</p>
              </>
            )}
          </div>

          {errors && (
            <div className="mt-3 rounded-xl border border-danger/20 bg-danger/5 p-4">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-danger">
                <AlertTriangle className="h-3.5 w-3.5" /> Import failed
              </p>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-danger/90">
                {errors.map((e, i) => (
                  <li key={i}>• {e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
