"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Download, Loader2, Smartphone, Monitor, Globe2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

type FunnelStep = { key: string; label: string; sessions: number };
type TrafficSource = { source: string; medium: string; sessions: number; orders: number; revenue: number };
type DeviceRow = { deviceType: string; sessions: number };
type PlatformRow = { platform: string; sessions: number };
type TicketPhaseRow = {
  id: string;
  name: string;
  ticketTypeName: string;
  status: string;
  allocation: number;
  soldCount: number;
  ordersInRange: number;
  ticketsSoldInRange: number;
  revenueInRange: number;
  checkedInInRange: number;
};
type DailySale = { date: string; orders: number; revenue: number };

type AnalyticsData = {
  range: { from: string; to: string };
  funnel: FunnelStep[];
  abandonment: { abandoned: number; expired: number; failed: number };
  trafficSources: TrafficSource[];
  devices: DeviceRow[];
  platforms: PlatformRow[];
  ticketPhases: TicketPhaseRow[];
  dailySales: DailySale[];
};

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

const PRESETS = [
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
] as const;

/** Per-event Analytics tab (spec section 2): funnel, traffic sources,
 *  device/platform breakdown, ticket-phase performance, and a sales trend
 *  — everything computed live by GET /api/campaigns/[id]/analytics for the
 *  selected date range, nothing hardcoded. */
export function AnalyticsPanel({ campaignId }: { campaignId: string }) {
  const [from, setFrom] = useState(daysAgoISO(29));
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/campaigns/${campaignId}/analytics?from=${from}&to=${to}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.funnel) {
          setError(d.error || "Could not load analytics.");
          return;
        }
        setData(d);
      })
      .catch(() => setError("Could not load analytics."))
      .finally(() => setLoading(false));
  }, [campaignId, from, to]);

  const maxFunnel = useMemo(() => (data ? Math.max(1, ...data.funnel.map((f) => f.sessions)) : 1), [data]);
  const maxDaily = useMemo(() => (data ? Math.max(1, ...data.dailySales.map((d) => d.revenue)) : 1), [data]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <BarChart3 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="font-display text-base font-semibold text-ink-900">Analytics</h3>
              <p className="text-xs text-ink-500">Funnel, traffic sources, and ticket performance for this event.</p>
            </div>
          </div>
          <a
            href={`/api/campaigns/${campaignId}/analytics/export?from=${from}&to=${to}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-3 py-2 text-xs font-medium text-ink-600 hover:bg-mist-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">From</label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">To</label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
          <div className="flex gap-1.5">
            {PRESETS.map((p) => (
              <Button
                key={p.label}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFrom(daysAgoISO(p.days - 1));
                  setTo(todayISO());
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-ink-400" />}
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      {data && (
        <>
          {/* Funnel */}
          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="text-sm font-semibold text-ink-900">Funnel</h4>
            <div className="mt-4 space-y-2.5">
              {data.funnel.map((step, i) => {
                const prev = i > 0 ? data.funnel[i - 1].sessions : step.sessions;
                const dropPct = prev > 0 ? Math.round(((prev - step.sessions) / prev) * 100) : 0;
                return (
                  <div key={step.key}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink-700">{step.label}</span>
                      <span className="text-ink-500">
                        {step.sessions.toLocaleString("en-IN")}
                        {i > 0 && dropPct > 0 && <span className="ml-1.5 text-danger/70">−{dropPct}%</span>}
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-mist-100">
                      <div
                        className="h-full rounded-full bg-[#521B2D] transition-all"
                        style={{ width: `${Math.max(2, (step.sessions / maxFunnel) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-4 border-t border-mist-100 pt-3 text-xs text-ink-500">
              <span>Abandoned checkout: <strong className="text-ink-800">{data.abandonment.abandoned}</strong></span>
              <span>Expired holds: <strong className="text-ink-800">{data.abandonment.expired}</strong></span>
              <span>Failed payments: <strong className="text-ink-800">{data.abandonment.failed}</strong></span>
            </div>
          </div>

          {/* Traffic sources + device/platform */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl2 border border-mist-200 bg-white p-5">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                <Globe2 className="h-4 w-4" /> Traffic Sources
              </h4>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                      <th className="py-2 pr-2 font-medium">Source / Medium</th>
                      <th className="px-2 py-2 font-medium">Sessions</th>
                      <th className="px-2 py-2 font-medium">Orders</th>
                      <th className="py-2 pl-2 font-medium">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trafficSources.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-ink-400">No visits in this range yet.</td>
                      </tr>
                    ) : (
                      data.trafficSources.map((t) => (
                        <tr key={`${t.source}-${t.medium}`} className="border-b border-mist-100 last:border-0">
                          <td className="py-2 pr-2 font-medium text-ink-800">
                            {t.source} <span className="text-ink-400">/ {t.medium}</span>
                          </td>
                          <td className="px-2 py-2 text-ink-600">{t.sessions}</td>
                          <td className="px-2 py-2 text-ink-600">{t.orders}</td>
                          <td className="py-2 pl-2 text-ink-600">₹{t.revenue.toLocaleString("en-IN")}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl2 border border-mist-200 bg-white p-5">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                <Smartphone className="h-4 w-4" /> Device &amp; Platform
              </h4>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Device</p>
                  <div className="space-y-1.5">
                    {data.devices.length === 0 && <p className="text-xs text-ink-400">No data yet.</p>}
                    {data.devices.map((d) => (
                      <div key={d.deviceType} className="flex items-center justify-between text-xs">
                        <span className="capitalize text-ink-700">{d.deviceType.toLowerCase()}</span>
                        <span className="font-medium text-ink-900">{d.sessions}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    <Monitor className="h-3 w-3" /> Platform
                  </p>
                  <div className="space-y-1.5">
                    {data.platforms.length === 0 && <p className="text-xs text-ink-400">No data yet.</p>}
                    {data.platforms.map((p) => (
                      <div key={p.platform} className="flex items-center justify-between text-xs">
                        <span className="capitalize text-ink-700">{p.platform.toLowerCase()}</span>
                        <span className="font-medium text-ink-900">{p.sessions}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Ticket phase breakdown */}
          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="text-sm font-semibold text-ink-900">Ticket Phases</h4>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-mist-200 uppercase tracking-wide text-ink-500">
                    <th className="py-2 pr-2 font-medium">Phase</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="px-2 py-2 font-medium">Sold / Allocation</th>
                    <th className="px-2 py-2 font-medium">Orders (range)</th>
                    <th className="px-2 py-2 font-medium">Revenue (range)</th>
                    <th className="py-2 pl-2 font-medium">Checked in (range)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ticketPhases.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-ink-400">No ticket phases configured yet.</td>
                    </tr>
                  ) : (
                    data.ticketPhases.map((p) => (
                      <tr key={p.id} className="border-b border-mist-100 last:border-0">
                        <td className="py-2 pr-2 font-medium text-ink-800">
                          {p.ticketTypeName} <span className="text-ink-400">— {p.name}</span>
                        </td>
                        <td className="px-2 py-2 text-ink-600">{p.status}</td>
                        <td className="px-2 py-2 text-ink-600">{p.soldCount} / {p.allocation}</td>
                        <td className="px-2 py-2 text-ink-600">{p.ordersInRange}</td>
                        <td className="px-2 py-2 text-ink-600">₹{p.revenueInRange.toLocaleString("en-IN")}</td>
                        <td className="py-2 pl-2 text-ink-600">{p.checkedInInRange}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daily sales trend */}
          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="text-sm font-semibold text-ink-900">Sales Trend</h4>
            <div className="mt-4 flex h-32 items-end gap-[3px] overflow-x-auto">
              {data.dailySales.map((d) => (
                <div key={d.date} className="group relative flex-1" style={{ minWidth: 4 }}>
                  <div
                    className="w-full rounded-t bg-[#521B2D]/70 transition-all group-hover:bg-[#521B2D]"
                    style={{ height: `${Math.max(2, (d.revenue / maxDaily) * 100)}%` }}
                  />
                  <div className="pointer-events-none absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink-900 px-2 py-1 text-[10px] text-white group-hover:block">
                    {d.date}: ₹{d.revenue.toLocaleString("en-IN")} ({d.orders})
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
