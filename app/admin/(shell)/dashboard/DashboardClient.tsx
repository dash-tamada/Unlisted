"use client";

import Link from "next/link";
import { formatEventDateIST } from "@/lib/ist-time";
import type { PlatformStats, PartnerStats } from "@/lib/dashboard-stats";
import {
  Megaphone,
  Radio,
  FileEdit,
  Users,
  ClipboardCheck,
  PlusCircle,
  ListChecks,
  BarChart3,
  Download,
  QrCode,
  MousePointerClick,
  ShoppingCart,
  IndianRupee,
  UserX,
  ScanLine,
  Globe2,
  CalendarClock,
  CheckCircle2,
  Ticket as TicketIcon,
  Building2,
} from "lucide-react";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { QuickAction } from "@/components/admin/QuickAction";

const APPROVAL_BADGE_TONE: Record<string, "live" | "draft" | "gold" | "danger"> = {
  NOT_SUBMITTED: "draft",
  PENDING_APPROVAL: "gold",
  CHANGES_REQUESTED: "gold",
  APPROVED: "live",
  REJECTED: "danger",
  PENDING_REAPPROVAL: "gold",
};

const APPROVAL_LABEL: Record<string, string> = {
  NOT_SUBMITTED: "Not Submitted",
  PENDING_APPROVAL: "Pending Approval",
  CHANGES_REQUESTED: "Changes Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PENDING_REAPPROVAL: "Pending Reapproval",
};

// Stats are fetched on the server (see page.tsx) and passed in, so the
// dashboard renders with data in the initial HTML — no client-side fetch
// waterfall. Kept a Client Component for the interactive charts/links.
export function DashboardClient({ stats }: { stats: PlatformStats | PartnerStats | null }) {
  if (stats?.scope === "partner") {
    return <PartnerDashboard stats={stats} />;
  }
  return <PlatformDashboard stats={stats as PlatformStats | null} />;
}

function PartnerDashboard({ stats }: { stats: PartnerStats | null }) {
  const remarksToShow = stats?.recentEvents.filter((e) => e.approvalStatus === "CHANGES_REQUESTED" && e.approvalRemarks) ?? [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Overview</h1>
        <p className="mt-1 text-sm text-ink-500">A snapshot of your company&apos;s events, sales, and revenue.</p>
      </div>

      {remarksToShow.length > 0 && (
        <div className="space-y-2">
          {remarksToShow.map((e) => (
            <div key={e.id} className="rounded-xl border border-gold-400/30 bg-gold-400/10 px-4 py-3 text-sm text-ink-800">
              <span className="font-medium">Changes requested on &ldquo;{e.name}&rdquo;:</span> {e.approvalRemarks}{" "}
              <Link href={`/admin/events/${e.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                Review & resubmit
              </Link>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Events" value={stats?.totals.totalEvents ?? 0} icon={Megaphone} accent="ink" index={0} />
        <StatCard label="Live Events" value={stats?.totals.liveEvents ?? 0} icon={Radio} accent="success" index={1} />
        <StatCard label="Upcoming Events" value={stats?.totals.upcomingEvents ?? 0} icon={CalendarClock} accent="brand" index={2} />
        <StatCard label="Completed Events" value={stats?.totals.completedEvents ?? 0} icon={CheckCircle2} accent="gold" index={3} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending Approval" value={stats?.totals.pendingApprovalEvents ?? 0} icon={ClipboardCheck} accent="gold" index={0} />
        <StatCard label="Tickets Sold" value={stats?.totals.totalTicketsSold ?? 0} icon={TicketIcon} accent="brand" index={1} />
        <StatCard label="Total Attendees" value={stats?.totals.totalAttendees ?? 0} icon={Users} accent="ink" index={2} />
        <StatCard label="Total Revenue" value={stats?.totals.totalRevenue ?? 0} prefix="₹" icon={IndianRupee} accent="success" index={3} />
      </div>

      <div>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">Ticket Sales (Orders)</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">
          <StatCard label="Today" value={stats?.sales.today ?? 0} icon={ShoppingCart} accent="brand" index={0} />
          <StatCard label="This Week" value={stats?.sales.thisWeek ?? 0} icon={ShoppingCart} accent="gold" index={1} />
          <StatCard label="This Month" value={stats?.sales.thisMonth ?? 0} icon={ShoppingCart} accent="success" index={2} />
        </div>
      </div>

      <div>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">Revenue</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Gross Revenue" value={stats?.revenue.gross ?? 0} prefix="₹" icon={IndianRupee} accent="ink" index={0} />
          <StatCard label="Discounts" value={stats?.revenue.discounts ?? 0} prefix="₹" icon={IndianRupee} accent="gold" index={1} />
          <StatCard label="Taxes" value={stats?.revenue.taxes ?? 0} prefix="₹" icon={IndianRupee} accent="brand" index={2} />
          <StatCard label="Net Revenue" value={stats?.revenue.net ?? 0} prefix="₹" icon={IndianRupee} accent="success" index={3} />
        </div>
      </div>

      {stats?.ticketing && (
        <div>
          <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">
            Traffic &amp; Checkout Funnel — Last {stats.ticketing.windowDays} Days
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Visitors" value={stats.ticketing.visitors} icon={Users} accent="brand" index={0} />
            <StatCard label="Checkout Started" value={stats.ticketing.checkoutStarted} icon={MousePointerClick} accent="gold" index={1} />
            <StatCard label="Successful Orders" value={stats.ticketing.successfulOrders} icon={ShoppingCart} accent="success" index={2} />
            <StatCard label="Abandoned Checkouts" value={stats.ticketing.abandoned} icon={UserX} accent="ink" index={3} />
          </div>
          <div className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5">
                  <Globe2 className="h-4 w-4" /> Top Traffic Sources
                </CardTitle>
              </CardHeader>
              <CardBody>
                {stats.ticketing.topTrafficSources.length === 0 ? (
                  <div className="py-4 text-center text-sm text-ink-500">No visits recorded yet.</div>
                ) : (
                  <div className="space-y-2">
                    {stats.ticketing.topTrafficSources.map((t) => (
                      <div key={`${t.source}-${t.medium}`} className="flex items-center justify-between text-sm">
                        <span className="text-ink-700">
                          {t.source} <span className="text-ink-400">/ {t.medium}</span>
                        </span>
                        <span className="font-medium text-ink-900">{t.sessions.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
          <p className="mt-2 text-xs text-ink-500">
            This is your own events&apos; visitor and checkout activity, tracked by this platform. If you&apos;ve added
            your own Meta Pixel ID in Settings, your ad conversions also report separately into your own Meta Ads
            Manager account.
          </p>
        </div>
      )}

      <div>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">Quick Actions</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <QuickAction href="/admin/events/new" label="Create Event" icon={PlusCircle} index={0} />
          <QuickAction href="/admin/events" label="View Events" icon={ListChecks} index={1} />
          <QuickAction href="/admin/staff" label="Manage Staff" icon={Users} index={2} />
        </div>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Recent Events</CardTitle>
          <Link href="/admin/events" className="text-xs font-medium text-brand-600 hover:text-brand-700">
            View all
          </Link>
        </CardHeader>
        <CardBody>
          {!stats ? (
            <div className="py-10 text-center text-sm text-ink-500">Loading…</div>
          ) : stats.recentEvents.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-500">
              No events yet.{" "}
              <Link href="/admin/events/new" className="font-medium text-brand-600">
                Create your first event
              </Link>
              .
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                    <th className="py-3 font-medium">Event Name</th>
                    <th className="py-3 font-medium">Date</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Approval</th>
                    <th className="py-3 font-medium">Tickets Sold</th>
                    <th className="py-3 font-medium">Revenue</th>
                    <th className="py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentEvents.map((c) => (
                    <tr key={c.id} className="border-b border-mist-100 last:border-0 hover:bg-mist-50/70 transition-colors">
                      <td className="py-3.5 pr-4">
                        <Link href={`/admin/events/${c.id}`} className="font-medium text-ink-900 hover:text-brand-600">
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-3.5 text-ink-600">{c.date ? formatEventDateIST(c.date, "dd MMM yyyy") : "—"}</td>
                      <td className="py-3.5">
                        <Badge tone={c.status === "LIVE" ? "live" : "draft"}>{c.status === "LIVE" ? "Live" : "Draft"}</Badge>
                      </td>
                      <td className="py-3.5">
                        <Badge tone={APPROVAL_BADGE_TONE[c.approvalStatus] ?? "draft"}>{APPROVAL_LABEL[c.approvalStatus] ?? c.approvalStatus}</Badge>
                      </td>
                      <td className="py-3.5 text-ink-600">{c.ticketsSold.toLocaleString()}</td>
                      <td className="py-3.5 text-ink-600">₹{c.revenue.toLocaleString("en-IN")}</td>
                      <td className="py-3.5 text-right">
                        <Link href={`/admin/events/${c.id}`} className="text-xs font-medium text-brand-600 hover:text-brand-700">
                          View Event
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function PlatformDashboard({ stats }: { stats: PlatformStats | null }) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Overview</h1>
        <p className="mt-1 text-sm text-ink-500">A snapshot of your event performance across the platform.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total Events" value={stats?.totalCampaigns ?? 0} icon={Megaphone} accent="ink" index={0} />
        <StatCard label="Live Events" value={stats?.liveCampaigns ?? 0} icon={Radio} accent="success" index={1} />
        <StatCard label="Draft Events" value={stats?.draftCampaigns ?? 0} icon={FileEdit} accent="gold" index={2} />
        <StatCard label="Total Participants" value={stats?.totalParticipants ?? 0} icon={Users} accent="brand" index={3} />
        <StatCard label="Total Quiz Attempts" value={stats?.totalAttempts ?? 0} icon={ClipboardCheck} accent="ink" index={4} />
      </div>

      {stats?.eventPartners && (
        <div>
          <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">Event Partners</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Total Event Partners" value={stats.eventPartners.totalPartners} icon={Building2} accent="ink" index={0} />
            <StatCard label="Active Event Partners" value={stats.eventPartners.activePartners} icon={Building2} accent="success" index={1} />
            <StatCard label="Pending Event Approvals" value={stats.eventPartners.pendingApprovals} icon={ClipboardCheck} accent="gold" index={2} />
            <StatCard label="Live Partner Events" value={stats.eventPartners.liveEvents} icon={Radio} accent="brand" index={3} />
            <StatCard label="Total Partner Events" value={stats.eventPartners.totalEvents} icon={Megaphone} accent="ink" index={4} />
            <StatCard label="Partner Ticket Revenue" value={stats.eventPartners.ticketRevenue} prefix="₹" icon={IndianRupee} accent="success" index={5} />
          </div>
          {stats.eventPartners.pendingApprovals > 0 && (
            <div className="mt-3">
              <Link
                href="/admin/event-approvals"
                className="inline-flex items-center gap-1.5 rounded-lg bg-gold-400/15 px-3.5 py-2 text-xs font-medium text-gold-600 hover:bg-gold-400/25"
              >
                <ClipboardCheck className="h-3.5 w-3.5" /> {stats.eventPartners.pendingApprovals} event
                {stats.eventPartners.pendingApprovals !== 1 ? "s" : ""} waiting on your review
              </Link>
            </div>
          )}
        </div>
      )}

      <div>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">
          Ticketing — Last {stats?.ticketing?.windowDays ?? 30} Days
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Visitors" value={stats?.ticketing?.visitors ?? 0} icon={Users} accent="brand" index={0} />
          <StatCard label="Checkout Started" value={stats?.ticketing?.checkoutStarted ?? 0} icon={MousePointerClick} accent="gold" index={1} />
          <StatCard label="Successful Orders" value={stats?.ticketing?.successfulOrders ?? 0} icon={ShoppingCart} accent="success" index={2} />
          <StatCard label="Abandoned Checkouts" value={stats?.ticketing?.abandoned ?? 0} icon={UserX} accent="ink" index={3} />
          <StatCard label="Check-ins" value={stats?.ticketing?.checkins ?? 0} icon={ScanLine} accent="brand" index={4} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <StatCard label="Ticket Revenue" value={stats?.ticketing?.revenue ?? 0} prefix="₹" icon={IndianRupee} accent="success" index={0} />
          <Card className="lg:col-span-2">
            <CardHeader className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-1.5">
                <Globe2 className="h-4 w-4" /> Top Traffic Sources
              </CardTitle>
            </CardHeader>
            <CardBody>
              {!stats?.ticketing ? (
                <div className="py-4 text-center text-sm text-ink-500">Loading…</div>
              ) : stats.ticketing.topTrafficSources.length === 0 ? (
                <div className="py-4 text-center text-sm text-ink-500">No visits recorded yet.</div>
              ) : (
                <div className="space-y-2">
                  {stats.ticketing.topTrafficSources.map((t) => (
                    <div key={`${t.source}-${t.medium}`} className="flex items-center justify-between text-sm">
                      <span className="text-ink-700">
                        {t.source} <span className="text-ink-400">/ {t.medium}</span>
                      </span>
                      <span className="font-medium text-ink-900">{t.sessions.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
        {stats?.ticketing && stats.ticketing.dailySales.some((d) => d.revenue > 0) && (
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Sales Trend</CardTitle>
            </CardHeader>
            <CardBody>
              <div className="flex h-24 items-end gap-[3px]">
                {stats.ticketing.dailySales.map((d) => {
                  const max = Math.max(1, ...stats.ticketing!.dailySales.map((x) => x.revenue));
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ₹${d.revenue.toLocaleString("en-IN")}`}
                      className="group relative flex-1 rounded-t bg-brand-400/70 transition-all hover:bg-brand-500"
                      style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%`, minWidth: 3 }}
                    />
                  );
                })}
              </div>
            </CardBody>
          </Card>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-500">
          Quick Actions
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <QuickAction href="/admin/events/new" label="Create Event" icon={PlusCircle} index={0} />
          <QuickAction href="/admin/events" label="View Events" icon={ListChecks} index={1} />
          <QuickAction href="/admin/events?intent=results" label="View Results" icon={BarChart3} index={2} />
          <QuickAction href="/admin/events?intent=export" label="Export Results" icon={Download} index={3} />
          <QuickAction href="/admin/events?intent=qr" label="Download QR Codes" icon={QrCode} index={4} />
        </div>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Recent Events</CardTitle>
          <Link href="/admin/events" className="text-xs font-medium text-brand-600 hover:text-brand-700">
            View all
          </Link>
        </CardHeader>
        <CardBody>
          {!stats ? (
            <div className="py-10 text-center text-sm text-ink-500">Loading…</div>
          ) : stats.recentCampaigns.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-500">
              No events yet.{" "}
              <Link href="/admin/events/new" className="font-medium text-brand-600">
                Create your first event
              </Link>
              .
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                    <th className="py-3 font-medium">Event Name</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Created Date</th>
                    <th className="py-3 font-medium">Participants</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentCampaigns.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-mist-100 last:border-0 hover:bg-mist-50/70 transition-colors"
                    >
                      <td className="py-3.5 pr-4">
                        <Link href={`/admin/events/${c.id}/results`} className="font-medium text-ink-900 hover:text-brand-600">
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-3.5">
                        <Badge tone={c.status === "LIVE" ? "live" : "draft"}>
                          {c.status === "LIVE" ? "Live" : "Draft"}
                        </Badge>
                      </td>
                      <td className="py-3.5 text-ink-600">{formatEventDateIST(c.createdAt, "dd MMM yyyy")}</td>
                      <td className="py-3.5 text-ink-600">{c.participantCount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
