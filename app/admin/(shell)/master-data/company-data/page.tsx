"use client";

import { useEffect, useMemo, useState } from "react";
import { useDebouncedSearch } from "@/lib/use-debounced-search";
import { format } from "date-fns";
import { Download, Search, RotateCcw, ChevronLeft, ChevronRight, Contact } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { InlineNameEditor } from "@/components/admin/InlineNameEditor";

/**
 * Master Data -> Company Data. The general contact list imported with no
 * specific event (CompanyContact).
 *
 * This tab exists because the import for it already did: "Company Data"
 * uploads on the Walk-ins tab wrote rows that nothing in the app ever read
 * back, so a successful import looked like it had silently done nothing.
 */

type Contact = {
  id: string;
  fullName: string;
  mobile: string;
  age: number | null;
  gender: string | null;
  eventName: string | null;
  notes: string | null;
  sourceName: string | null;
  importedBy: string;
  createdAt: string;
};

const PAGE_SIZE = 50;

type Filters = { q: string; eventName: string; dateFrom: string; dateTo: string };
const EMPTY_FILTERS: Filters = { q: "", eventName: "", dateFrom: "", dateTo: "" };

function buildQuery(filters: Filters, page: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.eventName) params.set("eventName", filters.eventName);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  params.set("page", String(page));
  params.set("pageSize", String(PAGE_SIZE));
  return params.toString();
}

export default function CompanyDataPage() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchText, setSearchText] = useDebouncedSearch(filters.q, (q) => updateFilters({ q }));
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ contacts: Contact[]; total: number; eventNames: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const query = useMemo(() => buildQuery(filters, page), [filters, page]);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    fetch(`/api/admin/master-data/company-contacts?${query}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setLoadError(data?.error || `Could not load company data (HTTP ${res.status}).`);
          setResult(null);
          return;
        }
        setResult(data);
      })
      .catch(() => setLoadError("Could not load company data — check your connection and try again."))
      .finally(() => setLoading(false));
  }, [query]);

  function updateFilters(patch: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }

  const totalPages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label="Total Contacts" value={result?.total ?? 0} icon={Contact} />
        <StatCard label="Tagged With An Event" value={result?.eventNames.length ?? 0} icon={Contact} />
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <select
            value={filters.eventName}
            onChange={(e) => updateFilters({ eventName: e.target.value })}
            className="h-10 rounded-lg border border-mist-200 bg-white px-3 text-sm text-ink-900 lg:w-56"
          >
            <option value="">Every Event Name</option>
            {(result?.eventNames ?? []).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => updateFilters({ dateFrom: e.target.value })}
              className="h-10 rounded-lg border border-mist-200 px-3 text-sm text-ink-900"
            />
            <span className="text-xs text-ink-500">to</span>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => updateFilters({ dateTo: e.target.value })}
              className="h-10 rounded-lg border border-mist-200 px-3 text-sm text-ink-900"
            />
          </div>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/50" />
            <Input
              placeholder="Search name or mobile…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
            <a
              href={`/api/admin/master-data/company-contacts/export?${query}&format=csv`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a
              href={`/api/admin/master-data/company-contacts/export?${query}&format=xlsx`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <Download className="h-3.5 w-3.5" /> Excel
            </a>
          </div>
        </div>
      </div>

      {loadError && <div className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{loadError}</div>}

      {loading && !result ? (
        <div className="py-20 text-center text-sm text-ink-500">Loading company data…</div>
      ) : !result || result.contacts.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-20 text-center">
          <p className="text-sm text-ink-500">
            No company contacts{filters.q || filters.eventName || filters.dateFrom || filters.dateTo ? " match your filters" : " yet"}.
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Import a list from the Walk-ins tab with &ldquo;Company Data&rdquo; selected.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="border-b border-mist-200 bg-mist-50/60">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Name</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Mobile</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Age</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Gender</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Event Name</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Source Name</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Imported By</th>
                  <th className="px-4 py-3 text-xs font-semibold text-ink-600">Imported</th>
                </tr>
              </thead>
              <tbody>
                {result.contacts.map((c, i) => (
                  <tr key={c.id} className={i > 0 ? "border-t border-mist-200" : ""}>
                    <td className="px-4 py-3">
                      <InlineNameEditor
                        value={c.fullName}
                        onSave={async (name) => {
                          const res = await fetch(`/api/admin/master-data/company-contacts/${c.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) return data.error || "Could not save.";
                          setResult((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  contacts: prev.contacts.map((row) =>
                                    row.id === c.id ? { ...row, fullName: name } : row
                                  ),
                                }
                              : prev
                          );
                        }}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-700">{c.mobile}</td>
                    <td className="px-4 py-3 text-xs text-ink-700">{c.age ?? <span className="text-ink-500/50">—</span>}</td>
                    <td className="px-4 py-3 text-xs text-ink-700">{c.gender || <span className="text-ink-500/50">—</span>}</td>
                    <td className="px-4 py-3 text-xs">
                      {c.eventName ? <Badge tone="neutral">{c.eventName}</Badge> : <span className="text-ink-500/50">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-700">{c.sourceName || <span className="text-ink-500/50">—</span>}</td>
                    <td className="px-4 py-3 text-xs text-ink-500">{c.importedBy}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-500">
                      {format(new Date(c.createdAt), "dd MMM yyyy")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-500">
              Page {page} of {totalPages} · {result.total.toLocaleString()} contact
              {result.total === 1 ? "" : "s"}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
