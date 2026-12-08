"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { RefreshCw, Radio, Search, Users, Ticket as TicketIcon, CheckCircle2, Clock3, Link2, Copy, Check } from "lucide-react";
import { StatCard } from "@/components/ui/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

type RegistrationSummary = { total: number; checkedIn: number; balance: number; pending: number; rejected: number };
type TicketTypeSummary = { id: string; name: string; booked: number; checkedIn: number; balance: number };
type TicketSummary = { totals: { booked: number; checkedIn: number; balance: number }; ticketTypes: TicketTypeSummary[] };

type RegistrationRow = {
  id: string;
  fullName: string;
  mobile: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CHECKED_IN";
  uniqueCode: string;
  checkedInAt: string | null;
  checkedInByName: string | null;
  createdAt: string;
};
type TicketRow = {
  id: string;
  buyerName: string;
  buyerMobile: string;
  ticketType: string;
  code: string;
  checkedInAt: string | null;
  checkedInByName: string | null;
};

type ListKind = "balance" | "checkedin";
type SectionKind = "registrations" | "tickets";

type PublicLinkSettings = { enabled: boolean; accessCode: string | null };

type SummaryResponse = {
  eventType: "TICKETED" | "REGISTRATION";
  generatedAt: string;
  registration: RegistrationSummary | null;
  tickets: TicketSummary | null;
  // Only present for a caller who can also change it (MANAGE_EVENTS) — see
  // app/api/campaigns/[id]/live-dashboard/route.ts. null for a VIEW_ATTENDEES-
  // only staff account, which can see counts but shouldn't decide what's public.
  settings: PublicLinkSettings | null;
};

const POLL_MS = 4000;

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return format(new Date(iso), "d MMM, h:mm a");
  } catch {
    return "—";
  }
}

const STATUS_BADGE_TONE: Record<string, "live" | "draft" | "gold" | "danger" | "neutral"> = {
  PENDING: "gold",
  APPROVED: "neutral",
  REJECTED: "danger",
  CHECKED_IN: "live",
};

function SegmentedTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { key: T; label: string }[];
}) {
  return (
    <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
      {options.map((o) => (
        <button
          key={o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-medium transition-colors",
            value === o.key ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500/60" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" />
    </div>
  );
}

function ListMeta({ matchedCount, truncated, shown }: { matchedCount: number; truncated: boolean; shown: number }) {
  return (
    <p className="text-xs text-ink-500">
      {matchedCount === 0
        ? "No matches."
        : truncated
          ? `Showing the latest ${shown.toLocaleString()} of ${matchedCount.toLocaleString()} — narrow your search to see the rest.`
          : `${matchedCount.toLocaleString()} ${matchedCount === 1 ? "match" : "matches"}.`}
    </p>
  );
}

export function LiveDashboardPanel({ campaignId, campaignCode }: { campaignId: string; campaignCode: string }) {
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [section, setSection] = useState<SectionKind | null>(null);
  const [list, setList] = useState<ListKind>("balance");
  const [ticketTypeFilter, setTicketTypeFilter] = useState<string>("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [detail, setDetail] = useState<{ matchedCount: number; truncated: boolean; rows: (RegistrationRow | TicketRow)[] } | null>(
    null
  );
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"url" | "code" | null>(null);

  /** PATCHes the public link on/off or rotates its code, then folds the
   *  server's returned settings straight back into `summary` — the same
   *  object the GET poll refreshes, so this never drifts from what a
   *  concurrent poll would show. */
  async function updateLinkSettings(patch: { enabled?: boolean; regenerateCode?: boolean }) {
    setLinkBusy(true);
    setLinkError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/live-dashboard`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.settings) {
        setLinkError(data?.error || "Could not update the public link.");
        return;
      }
      setSummary((prev) => (prev ? { ...prev, settings: data.settings } : prev));
    } catch {
      setLinkError("Could not reach the server — check your connection.");
    } finally {
      setLinkBusy(false);
    }
  }

  async function copyToClipboard(text: string, which: "url" | "code") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied((c) => (c === which ? null : c)), 1500);
    } catch {
      // Clipboard API can be unavailable (non-HTTPS origin, older browser) —
      // the value is still shown and selectable, just not auto-copied.
    }
  }

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/live-dashboard`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setLoadError(data?.error || "Could not load live stats.");
        return;
      }
      setLoadError(null);
      setSummary(data);
      setLastFetchedAt(new Date());
      setSection((prev) => prev ?? (data.registration ? "registrations" : data.tickets ? "tickets" : null));
    } catch {
      setLoadError("Could not reach the server — check your connection.");
    }
  }, [campaignId]);

  const loadDetail = useCallback(async () => {
    if (!section || inFlight.current) return;
    inFlight.current = true;
    try {
      const params = new URLSearchParams({ detail: section, list });
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (section === "tickets" && ticketTypeFilter) params.set("ticketTypeId", ticketTypeFilter);
      const res = await fetch(`/api/campaigns/${campaignId}/live-dashboard?${params.toString()}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) return;
      setSummary(data);
      setLoadError(null);
      setLastFetchedAt(new Date());
      if (data.detail) setDetail({ matchedCount: data.detail.matchedCount, truncated: data.detail.truncated, rows: data.detail.rows });
    } finally {
      inFlight.current = false;
    }
  }, [campaignId, section, list, debouncedQuery, ticketTypeFilter]);

  useEffect(() => {
    loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  useEffect(() => {
    setDetail(null);
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadDetail();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadDetail();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [autoRefresh, loadDetail]);

  async function manualRefresh() {
    setRefreshing(true);
    await loadDetail();
    setRefreshing(false);
  }

  if (loadError && !summary) {
    return (
      <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-center text-sm text-danger">
        {loadError}
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={loadSummary}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!summary) {
    return <div className="py-16 text-center text-sm text-ink-500">Loading live dashboard…</div>;
  }

  const hasRegistrations = !!summary.registration;
  const hasTickets = !!summary.tickets;

  if (!hasRegistrations && !hasTickets) {
    return (
      <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-center text-sm text-ink-500">
        Nothing to show yet — this event has no registrations or tickets so far.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-mist-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <Badge tone="live">Live</Badge>
          <p className="text-xs text-ink-500">
            {lastFetchedAt ? `Updated ${formatDistanceToNow(lastFetchedAt, { addSuffix: true })}` : "—"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
              autoRefresh ? "border-success/30 bg-success/10 text-success" : "border-mist-200 text-ink-500 hover:bg-mist-50"
            )}
            title={autoRefresh ? `Refreshing every ${POLL_MS / 1000}s while this tab is open` : "Auto-refresh paused"}
          >
            <Radio className="h-3.5 w-3.5" /> {autoRefresh ? "Auto-refresh on" : "Auto-refresh off"}
          </button>
          <Button variant="secondary" size="sm" onClick={manualRefresh} disabled={refreshing}>
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {summary.settings && (
        <PublicLinkPanel
          campaignCode={campaignCode}
          settings={summary.settings}
          busy={linkBusy}
          error={linkError}
          copied={copied}
          onToggle={(enabled) => updateLinkSettings({ enabled })}
          onRegenerate={() => updateLinkSettings({ regenerateCode: true })}
          onCopy={copyToClipboard}
        />
      )}

      {hasRegistrations && hasTickets && section && (
        <SegmentedTabs
          value={section}
          onChange={(v) => {
            setSection(v);
            setList("balance");
            setTicketTypeFilter("");
            setQuery("");
          }}
          options={[
            { key: "registrations", label: "Registrations" },
            { key: "tickets", label: "Tickets" },
          ]}
        />
      )}

      {section === "registrations" && summary.registration && (
        <RegistrationSection
          summary={summary.registration}
          list={list}
          onListChange={(v) => {
            setList(v);
            setQuery("");
          }}
          query={query}
          onQueryChange={setQuery}
          detail={detail as { matchedCount: number; truncated: boolean; rows: RegistrationRow[] } | null}
        />
      )}

      {section === "tickets" && summary.tickets && (
        <TicketSection
          summary={summary.tickets}
          list={list}
          onListChange={(v) => {
            setList(v);
            setQuery("");
          }}
          query={query}
          onQueryChange={setQuery}
          ticketTypeFilter={ticketTypeFilter}
          onTicketTypeFilterChange={setTicketTypeFilter}
          detail={detail as { matchedCount: number; truncated: boolean; rows: TicketRow[] } | null}
        />
      )}
    </div>
  );
}

/** The admin-only "share this" box: the public link + its access code, an
 *  enable/disable toggle, and a regenerate button. Rendered only when the
 *  GET response's `settings` is non-null (see the type comment above) —
 *  never shown to a VIEW_ATTENDEES-only staff account. Builds the URL from
 *  window.location.origin, matching how every other public link in this
 *  codebase is built (see EventRegistrationPanel.tsx) rather than an env
 *  var, so it's always correct for whatever domain the admin is on. */
function PublicLinkPanel({
  campaignCode,
  settings,
  busy,
  error,
  copied,
  onToggle,
  onRegenerate,
  onCopy,
}: {
  campaignCode: string;
  settings: PublicLinkSettings;
  busy: boolean;
  error: string | null;
  copied: "url" | "code" | null;
  onToggle: (enabled: boolean) => void;
  onRegenerate: () => void;
  onCopy: (text: string, which: "url" | "code") => void;
}) {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const url = origin ? `${origin}/campaign/${campaignCode}/live-dashboard` : "";

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 shrink-0 text-ink-500" />
          <div>
            <p className="text-sm font-medium text-ink-900">Public Live Link</p>
            <p className="text-xs text-ink-500">
              A no-login link showing only the live counts above — never the checked-in/not-checked-in lists.
            </p>
          </div>
        </div>
        <button
          onClick={() => onToggle(!settings.enabled)}
          disabled={busy}
          className={cn(
            "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
            settings.enabled ? "border-success/30 bg-success/10 text-success" : "border-mist-200 text-ink-500 hover:bg-mist-50"
          )}
        >
          {settings.enabled ? "Enabled" : "Enable"}
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {settings.enabled && settings.accessCode && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-w-0 rounded-lg border border-mist-200 bg-mist-50 px-3 py-2 font-mono text-xs text-ink-700"
            />
            <Button variant="secondary" size="sm" onClick={() => onCopy(url, "url")} disabled={!url}>
              {copied === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-lg border border-mist-200 bg-mist-50 px-3 py-2 text-center font-mono text-sm tracking-[0.3em] text-ink-900">
              {settings.accessCode}
            </div>
            <Button variant="secondary" size="sm" onClick={() => onCopy(settings.accessCode!, "code")}>
              {copied === "code" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
            <Button variant="secondary" size="sm" onClick={onRegenerate} disabled={busy}>
              Regenerate
            </Button>
          </div>
          <p className="text-xs text-ink-500">
            Anyone with this link needs the code above to view it. Regenerating invalidates the old code immediately.
          </p>
        </div>
      )}
    </div>
  );
}

function RegistrationSection({
  summary,
  list,
  onListChange,
  query,
  onQueryChange,
  detail,
}: {
  summary: RegistrationSummary;
  list: ListKind;
  onListChange: (v: ListKind) => void;
  query: string;
  onQueryChange: (v: string) => void;
  detail: { matchedCount: number; truncated: boolean; rows: RegistrationRow[] } | null;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Registered" value={summary.total} icon={Users} accent="brand" />
        <StatCard label="Checked In" value={summary.checkedIn} icon={CheckCircle2} accent="success" />
        <StatCard label="Balance (Not Checked In)" value={summary.balance} icon={Clock3} accent="gold" />
        <StatCard label="Pending Approval" value={summary.pending} icon={Clock3} accent="ink" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedTabs
          value={list}
          onChange={onListChange}
          options={[
            { key: "balance", label: `Not Checked In (${summary.balance})` },
            { key: "checkedin", label: `Checked In (${summary.checkedIn})` },
          ]}
        />
        <SearchBox value={query} onChange={onQueryChange} placeholder="Search name, mobile or code…" />
      </div>

      <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
        <div className="max-h-[28rem] overflow-y-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="sticky top-0 bg-mist-50 text-xs text-ink-500">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Mobile</th>
                <th className="px-4 py-3 font-medium">Code</th>
                {list === "balance" ? (
                  <th className="px-4 py-3 font-medium">Status</th>
                ) : (
                  <>
                    <th className="px-4 py-3 font-medium">Checked In At</th>
                    <th className="px-4 py-3 font-medium">By</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-100">
              {!detail ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-ink-500">
                    Loading…
                  </td>
                </tr>
              ) : detail.rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-ink-500">
                    No one here.
                  </td>
                </tr>
              ) : (
                detail.rows.map((r) => (
                  <tr key={r.id} className="text-ink-800">
                    <td className="px-4 py-2.5 font-medium">{r.fullName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-ink-600">{r.mobile}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-ink-600">{r.uniqueCode}</td>
                    {list === "balance" ? (
                      <td className="px-4 py-2.5">
                        <Badge tone={STATUS_BADGE_TONE[r.status] ?? "neutral"}>{r.status}</Badge>
                      </td>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 text-xs text-ink-600">{formatDateTime(r.checkedInAt)}</td>
                        <td className="px-4 py-2.5 text-xs text-ink-600">{r.checkedInByName || "—"}</td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-mist-100 px-4 py-2.5">
          <ListMeta matchedCount={detail?.matchedCount ?? 0} truncated={detail?.truncated ?? false} shown={detail?.rows.length ?? 0} />
        </div>
      </div>
    </div>
  );
}

function TicketSection({
  summary,
  list,
  onListChange,
  query,
  onQueryChange,
  ticketTypeFilter,
  onTicketTypeFilterChange,
  detail,
}: {
  summary: TicketSummary;
  list: ListKind;
  onListChange: (v: ListKind) => void;
  query: string;
  onQueryChange: (v: string) => void;
  ticketTypeFilter: string;
  onTicketTypeFilterChange: (v: string) => void;
  detail: { matchedCount: number; truncated: boolean; rows: TicketRow[] } | null;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Booked" value={summary.totals.booked} icon={TicketIcon} accent="brand" />
        <StatCard label="Checked In" value={summary.totals.checkedIn} icon={CheckCircle2} accent="success" />
        <StatCard label="Balance (Not Checked In)" value={summary.totals.balance} icon={Clock3} accent="gold" />
      </div>

      {summary.ticketTypes.length > 0 && (
        <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-mist-50 text-xs text-ink-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Ticket Type</th>
                <th className="px-4 py-2.5 font-medium">Booked</th>
                <th className="px-4 py-2.5 font-medium">Checked In</th>
                <th className="px-4 py-2.5 font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-100">
              {summary.ticketTypes.map((t) => (
                <tr key={t.id} className="text-ink-800">
                  <td className="px-4 py-2.5 font-medium">{t.name}</td>
                  <td className="px-4 py-2.5 tabular-nums">{t.booked}</td>
                  <td className="px-4 py-2.5 tabular-nums text-success">{t.checkedIn}</td>
                  <td className="px-4 py-2.5 tabular-nums text-gold-600">{t.balance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedTabs
          value={list}
          onChange={onListChange}
          options={[
            { key: "balance", label: `Not Checked In (${summary.totals.balance})` },
            { key: "checkedin", label: `Checked In (${summary.totals.checkedIn})` },
          ]}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {summary.ticketTypes.length > 1 && (
            <select
              value={ticketTypeFilter}
              onChange={(e) => onTicketTypeFilterChange(e.target.value)}
              className="rounded-xl border border-mist-200 bg-white px-3 py-2.5 text-sm text-ink-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/40"
            >
              <option value="">All ticket types</option>
              {summary.ticketTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <SearchBox value={query} onChange={onQueryChange} placeholder="Search name, mobile or code…" />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
        <div className="max-h-[28rem] overflow-y-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="sticky top-0 bg-mist-50 text-xs text-ink-500">
              <tr>
                <th className="px-4 py-3 font-medium">Buyer</th>
                <th className="px-4 py-3 font-medium">Mobile</th>
                <th className="px-4 py-3 font-medium">Ticket Type</th>
                <th className="px-4 py-3 font-medium">Code</th>
                {list === "checkedin" && (
                  <>
                    <th className="px-4 py-3 font-medium">Checked In At</th>
                    <th className="px-4 py-3 font-medium">By</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-100">
              {!detail ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-ink-500">
                    Loading…
                  </td>
                </tr>
              ) : detail.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-ink-500">
                    No one here.
                  </td>
                </tr>
              ) : (
                detail.rows.map((t) => (
                  <tr key={t.id} className="text-ink-800">
                    <td className="px-4 py-2.5 font-medium">{t.buyerName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-ink-600">{t.buyerMobile}</td>
                    <td className="px-4 py-2.5">{t.ticketType}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-ink-600">{t.code}</td>
                    {list === "checkedin" && (
                      <>
                        <td className="px-4 py-2.5 text-xs text-ink-600">{formatDateTime(t.checkedInAt)}</td>
                        <td className="px-4 py-2.5 text-xs text-ink-600">{t.checkedInByName || "—"}</td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-mist-100 px-4 py-2.5">
          <ListMeta matchedCount={detail?.matchedCount ?? 0} truncated={detail?.truncated ?? false} shown={detail?.rows.length ?? 0} />
        </div>
      </div>
    </div>
  );
}
