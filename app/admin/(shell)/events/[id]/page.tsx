"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Users, Ticket, Tags, LayoutList, DoorOpen, Link2, BarChart3, History, Receipt, TicketPercent, AlertCircle, Send, CheckCircle2, XCircle, MessageSquareWarning, ShoppingBag, ClipboardList, MessagesSquare, CalendarClock, Sparkles, Radio } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { EventRegistrationPanel, type EventRegistrationCampaign } from "@/components/admin/EventRegistrationPanel";
import { LiveDashboardPanel } from "@/components/admin/LiveDashboardPanel";
import { CampaignDetailsPanel } from "@/components/admin/CampaignDetailsPanel";
import { GatesPanel } from "@/components/admin/GatesPanel";
import { TicketPhasesPanel } from "@/components/admin/TicketPhasesPanel";
import { OrdersPanel } from "@/components/admin/OrdersPanel";
import { GstPanel } from "@/components/admin/GstPanel";
import { CouponsPanel } from "@/components/admin/CouponsPanel";
import { TrackingLinksPanel } from "@/components/admin/TrackingLinksPanel";
import { AnalyticsPanel } from "@/components/admin/AnalyticsPanel";
import { AuditLogPanel } from "@/components/admin/AuditLogPanel";
import { FeedbackPanel } from "@/components/admin/FeedbackPanel";
import { CancelReschedulePanel } from "@/components/admin/CancelReschedulePanel";
import { EventPassDesigner } from "@/components/admin/EventPassDesigner";
import { FotoowlPanel } from "@/components/admin/FotoowlPanel";

type CampaignDetail = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type: "QUIZ" | "SPIN_WHEEL" | null;
  competitionEnabled: boolean;
  otpVerificationRequired: boolean;
  walkInEnabled: boolean;
  walkInCustomFields: EventRegistrationCampaign["eventCustomFields"];
  eventRegistrationEnabled: boolean;
  eventType: "TICKETED" | "REGISTRATION";
  eventMaxAttendeesPerRegistration: number | null;
  eventBannerUrl: string | null;
  spotlightImageUrl: string | null;
  eventDescription: string | null;
  eventAgeFieldEnabled: boolean;
  eventCustomFields: EventRegistrationCampaign["eventCustomFields"];
  eventMaxRegistrations: number | null;
  eventRegistrationEmbedCode: string | null;
  eventBookingBannerUrl: string | null;
  venue: string | null;
  venueLink: string | null;
  city: string | null;
  organizerName: string | null;
  propertyLocationName: string | null;
  propertyLocationAddress: string | null;
  startDate: string | null;
  endDate: string | null;
  eventDetailBannerUrl: string | null;
  durationLabel: string | null;
  ageGroup: string | null;
  language: string | null;
  genre: string | null;
  bestSuitedFor: string | null;
  tags: string[] | null;
  isPaid: boolean;
  priceAmount: number | null;
  fillingFast: boolean;
  category: string | null;
  organizationId: string | null;
  approvalStatus: string;
  approvalRemarks: string | null;
  salesPaused: boolean;
  storefrontVisible: boolean;
  _count?: { participants: number; questions: number };
};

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

const TABS = [
  { key: "details", label: "Details", icon: LayoutList },
  { key: "registration", label: "Registration", icon: ClipboardList },
  { key: "live", label: "Live Dashboard", icon: Radio },
  { key: "pass", label: "Pass Design", icon: Sparkles },
  { key: "photos", label: "Photos", icon: LayoutList },
  { key: "tickets", label: "Tickets", icon: Tags },
  { key: "orders", label: "Orders", icon: ShoppingBag },
  { key: "gst", label: "GST", icon: Receipt },
  { key: "coupons", label: "Coupons", icon: TicketPercent },
  { key: "gates", label: "Gates", icon: DoorOpen },
  { key: "links", label: "Tracking Links", icon: Link2 },
  { key: "analytics", label: "Analytics", icon: BarChart3 },
  { key: "audit", label: "Audit Log", icon: History },
  { key: "engage", label: "Feedback & Messages", icon: MessagesSquare },
  { key: "cancel-reschedule", label: "Cancel & Reschedule", icon: CalendarClock },
] as const;

// A Registration event has no ticketing/orders/coupons/gst/gates; a Ticketed
// event has no Registration builder. `details`, `analytics` and `audit` show
// for both.
const REGISTRATION_TABS = new Set(["details", "registration", "live", "pass", "links", "analytics", "audit"]);
const TICKETED_HIDDEN = new Set(["registration", "pass"]);

function visibleTabsFor(eventType: "TICKETED" | "REGISTRATION") {
  return TABS.filter((t) => (eventType === "REGISTRATION" ? REGISTRATION_TABS.has(t.key) : !TICKETED_HIDDEN.has(t.key)));
}

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Honor ?tab=<key> (e.g. the "Bookings" card button deep-links to Orders).
  const initialTab = TABS.find((t) => t.key === searchParams.get("tab"))?.key ?? "details";
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>(initialTab);
  const [busy, setBusy] = useState(false);
  const [otpConfigured, setOtpConfigured] = useState(true);
  const [portalKind, setPortalKind] = useState<"platform" | "partner" | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [reviewAction, setReviewAction] = useState<"REJECT" | "REQUEST_CHANGES" | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((r) => r.json())
      .then((d) => setPortalKind(d.kind === "partner" ? "partner" : "platform"))
      .catch(() => setPortalKind("platform"));
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/campaigns/${params.id}`);
      // A failed request can come back as a non-JSON error page (e.g. an
      // unhandled 500) — parse defensively so that case shows an error
      // instead of throwing here and leaving the page stuck on "Loading
      // campaign…" forever.
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.campaign) {
        if (res.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(data?.error || "Could not load this event. Please try again.");
        }
        return;
      }
      setLoadError(null);
      setCampaign(data.campaign);
      setOtpConfigured(data.otpConfigured !== false);
    } catch {
      setLoadError("Could not load this event — check your connection and try again.");
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  // If the active tab isn't valid for this event's type (e.g. "tickets" on a
  // Registration event, or a deep-linked ?tab=), fall back to Details.
  useEffect(() => {
    if (campaign && !visibleTabsFor(campaign.eventType).some((t) => t.key === tab)) {
      setTab("details");
    }
  }, [campaign, tab]);

  async function patchCampaign(body: Record<string, unknown>) {
    const res = await fetch(`/api/campaigns/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Could not update event.");
    }
    await load();
  }

  async function handleGoLiveToggle(next: boolean) {
    setBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${params.id}/golive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goLive: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSubmitError(data.error || "Could not update Go Live status.");
      } else {
        setSubmitError(null);
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitForApproval() {
    setSubmitting(true);
    setSubmitError(null);
    setMissingFields([]);
    try {
      const res = await fetch(`/api/campaigns/${params.id}/submit-approval`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || "Could not submit event for approval.");
        setMissingFields(data.missingFields || []);
        return;
      }
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReview(action: "APPROVE" | "REJECT" | "REQUEST_CHANGES") {
    setReviewing(true);
    setReviewError(null);
    try {
      const res = await fetch(`/api/campaigns/${params.id}/approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, remarks: reviewRemarks }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewError(data.error || "Could not record this decision.");
        return;
      }
      setReviewAction(null);
      setReviewRemarks("");
      await load();
    } finally {
      setReviewing(false);
    }
  }

  if (notFound) {
    return <div className="py-20 text-center text-sm text-ink-500">Event not found.</div>;
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <button
          onClick={load}
          className="mt-4 rounded-lg border border-mist-200 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!campaign) {
    return <div className="py-20 text-center text-sm text-ink-500">Loading event…</div>;
  }

  const isOrgOwned = !!campaign.organizationId;
  const canGoLive = !isOrgOwned || campaign.approvalStatus === "APPROVED" || campaign.approvalStatus === "PENDING_REAPPROVAL";
  const canSubmit =
    isOrgOwned &&
    (campaign.approvalStatus === "NOT_SUBMITTED" ||
      campaign.approvalStatus === "CHANGES_REQUESTED" ||
      campaign.approvalStatus === "REJECTED");
  const pendingReview = isOrgOwned && (campaign.approvalStatus === "PENDING_APPROVAL" || campaign.approvalStatus === "PENDING_REAPPROVAL");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/events" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Events
        </Link>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">{campaign.name}</h1>
              <Badge tone={campaign.status === "LIVE" ? "live" : "draft"}>
                {campaign.status === "LIVE" ? "Live" : "Draft"}
              </Badge>
              {isOrgOwned && (
                <Badge tone={APPROVAL_BADGE_TONE[campaign.approvalStatus] ?? "draft"}>
                  {APPROVAL_LABEL[campaign.approvalStatus] ?? campaign.approvalStatus}
                </Badge>
              )}
              {campaign.salesPaused && <Badge tone="danger">Sales Paused</Badge>}
            </div>
            <p className="mt-1 font-mono text-xs text-ink-500">{campaign.code}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-3 rounded-xl border border-mist-200 bg-white px-4 py-2.5"
              title={!canGoLive ? "Super Admin approval is required before this event can go live." : undefined}
            >
              <span className="text-xs font-medium text-ink-600">Go Live</span>
              <Toggle
                checked={campaign.status === "LIVE"}
                onChange={handleGoLiveToggle}
                disabled={busy || (!canGoLive && campaign.status !== "LIVE")}
              />
            </div>
            <div
              className="flex items-center gap-3 rounded-xl border border-mist-200 bg-white px-4 py-2.5"
              title="When off, this event is hidden from the whole public storefront — listings and its own event page. Existing tickets/passes keep working."
            >
              <span className="text-xs font-medium text-ink-600">Show on storefront</span>
              <Toggle
                checked={campaign.storefrontVisible}
                onChange={(next) => patchCampaign({ storefrontVisible: next }).catch(() => {})}
                disabled={busy}
              />
            </div>
          </div>
        </div>
        {!campaign.storefrontVisible && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-gold-600">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Hidden from the storefront — this event won&apos;t appear anywhere public and its event page is unavailable. Existing tickets/passes still work.
          </p>
        )}
        {!canGoLive && campaign.status !== "LIVE" && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Super Admin approval is required before this event can go live.
          </p>
        )}
      </div>

      {isOrgOwned && (campaign.approvalStatus === "CHANGES_REQUESTED" || campaign.approvalStatus === "REJECTED") && campaign.approvalRemarks && (
        <div className="flex items-start gap-3 rounded-xl border border-gold-400/30 bg-gold-400/10 p-4">
          <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          <div>
            <p className="text-sm font-medium text-ink-800">
              {campaign.approvalStatus === "REJECTED" ? "This event was rejected" : "Changes were requested"}
            </p>
            <p className="mt-1 text-sm text-ink-600">{campaign.approvalRemarks}</p>
          </div>
        </div>
      )}

      {portalKind === "partner" && isOrgOwned && (
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink-800">Approval Status</p>
              <p className="mt-0.5 text-xs text-ink-500">
                {canSubmit
                  ? "Submit this event so the Super Admin can review it before it goes live."
                  : pendingReview
                    ? "Waiting on Super Admin review."
                    : "This event is approved."}
              </p>
            </div>
            {canSubmit && (
              <button
                onClick={handleSubmitForApproval}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink-900 px-4 py-2 text-xs font-semibold text-white hover:bg-ink-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {submitting ? "Submitting…" : "Submit for Approval"}
              </button>
            )}
          </div>
          {submitError && (
            <div className="mt-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
              <p className="font-medium">{submitError}</p>
              {missingFields.length > 0 && (
                <ul className="mt-1.5 list-inside list-disc space-y-0.5">
                  {missingFields.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {portalKind === "platform" && isOrgOwned && pendingReview && (
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <p className="text-sm font-medium text-ink-800">Event Review</p>
          <p className="mt-0.5 text-xs text-ink-500">This event is waiting on your approval before the partner can make it live.</p>
          {reviewError && <p className="mt-2 text-xs text-danger">{reviewError}</p>}
          {reviewAction && (
            <div className="mt-3">
              <textarea
                value={reviewRemarks}
                onChange={(e) => setReviewRemarks(e.target.value)}
                placeholder={reviewAction === "REJECT" ? "Reason for rejection (required)…" : "What needs to change (required)…"}
                rows={3}
                className="w-full rounded-lg border border-mist-200 px-3 py-2 text-sm focus:border-ink-400 focus:outline-none"
              />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => handleReview("APPROVE")}
              disabled={reviewing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink-900 px-4 py-2 text-xs font-semibold text-white hover:bg-ink-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
            </button>
            {reviewAction === "REQUEST_CHANGES" ? (
              <button
                onClick={() => handleReview("REQUEST_CHANGES")}
                disabled={reviewing || !reviewRemarks.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gold-400/40 bg-gold-400/10 px-4 py-2 text-xs font-semibold text-ink-800 hover:bg-gold-400/20 disabled:opacity-50"
              >
                <MessageSquareWarning className="h-3.5 w-3.5" /> Confirm Request Changes
              </button>
            ) : (
              <button
                onClick={() => setReviewAction("REQUEST_CHANGES")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-4 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
              >
                <MessageSquareWarning className="h-3.5 w-3.5" /> Request Changes
              </button>
            )}
            {reviewAction === "REJECT" ? (
              <button
                onClick={() => handleReview("REJECT")}
                disabled={reviewing || !reviewRemarks.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-danger/40 bg-danger/5 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" /> Confirm Reject
              </button>
            ) : (
              <button
                onClick={() => setReviewAction("REJECT")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-4 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            )}
          </div>
        </div>
      )}

      {/* Section navigation.
          There are eleven sections now, which is more than fits across the top
          without a horizontal scrollbar — and a scrollbar hides the tabs at
          the end (Analytics, Audit Log) behind a gesture nobody thinks to
          make. So on desktop this is a vertical rail styled like the main
          sidebar, just narrower and a size down, and every section is visible
          at once. Below lg it stays a horizontal scroller, because a vertical
          list on a phone would push the actual content off the screen. */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
        <nav className="lg:w-48 lg:shrink-0">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:hidden">
            <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
              {visibleTabsFor(campaign.eventType).map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:px-4",
                    tab === t.key ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
                  )}
                >
                  <t.icon className="h-3.5 w-3.5 shrink-0" /> {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sticky so the section list stays reachable on long panels
              (Analytics and the Audit Log both scroll well past a screen). */}
          <div className="hidden lg:sticky lg:top-6 lg:block lg:space-y-0.5">
            {visibleTabsFor(campaign.eventType).map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-all duration-200",
                  tab === t.key ? "bg-ink-900 text-white shadow-soft" : "text-ink-600 hover:bg-mist-100 hover:text-ink-900"
                )}
              >
                <t.icon className="h-4 w-4 shrink-0" />
                {t.label}
              </button>
            ))}
          </div>
        </nav>

        {/* min-w-0 is load-bearing: without it a wide child (the orders table,
            the GSTR sheet) forces this flex item past the viewport instead of
            scrolling inside its own container. */}
        <div className="min-w-0 flex-1">
          {tab === "details" && <CampaignDetailsPanel campaign={campaign} onSaved={load} />}
          {tab === "photos" && <FotoowlPanel campaignId={campaign.id} />}

          {tab === "registration" && (
            <EventRegistrationPanel
              campaign={campaign}
              enabled={campaign.eventRegistrationEnabled}
              onToggle={(next) => patchCampaign({ eventRegistrationEnabled: next })}
              onSaved={load}
              otpConfigured={otpConfigured}
            />
          )}

          {tab === "live" && <LiveDashboardPanel campaignId={campaign.id} campaignCode={campaign.code} />}

          {tab === "pass" && <EventPassDesigner campaignId={campaign.id} />}

          {tab === "tickets" && <TicketPhasesPanel campaignId={campaign.id} />}

          {tab === "orders" && <OrdersPanel campaignId={campaign.id} />}

          {tab === "gst" && <GstPanel campaignId={campaign.id} />}

          {tab === "coupons" && <CouponsPanel campaignId={campaign.id} />}

          {tab === "gates" && <GatesPanel campaignId={campaign.id} />}

          {tab === "links" && <TrackingLinksPanel campaignId={campaign.id} eventType={campaign.eventType === "REGISTRATION" ? "REGISTRATION" : "TICKETED"} />}

          {tab === "analytics" && <AnalyticsPanel campaignId={campaign.id} />}

          {tab === "audit" && <AuditLogPanel campaignId={campaign.id} />}

          {tab === "engage" && <FeedbackPanel campaignId={campaign.id} />}

          {tab === "cancel-reschedule" && <CancelReschedulePanel campaignId={campaign.id} />}
        </div>
      </div>
    </div>
  );
}
