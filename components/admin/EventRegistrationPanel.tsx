"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  Download,
  Users,
  CheckCircle2,
  Save,
  Check,
  AlertCircle,
  Link2,
  QrCode,
  ExternalLink,
  TriangleAlert,
  ShieldCheck,
  X,
  Clock,
  Undo2,
  Upload,
  Loader2,
} from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { StatCard } from "@/components/ui/StatCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { MediaUploadStep } from "@/components/campaign-wizard/MediaUploadStep";
import { StaffAssignmentPanel } from "./StaffAssignmentPanel";
import { EventCustomFieldsEditor, EventCustomField } from "./EventCustomFieldsEditor";

export type EventRegistrationCampaign = {
  id: string;
  code: string;
  status: "DRAFT" | "LIVE";
  eventBannerUrl: string | null;
  eventDescription: string | null;
  eventAgeFieldEnabled: boolean;
  eventCustomFields: EventCustomField[] | null;
  eventMaxRegistrations: number | null;
  eventMaxAttendeesPerRegistration: number | null;
  otpVerificationRequired: boolean;
  eventRegistrationEmbedCode: string | null;
  eventBookingBannerUrl: string | null;
  startDate: string | null;
  endDate: string | null;
};

// The registration's linked native ticket order, if it has one — a
// registration is auto-approved the instant someone registers, well before
// they've picked a ticket type and paid, so "Approved" alone never means a
// ticket was actually bought. See app/api/campaigns/[id]/registrations/
// route.ts's own comment for why this is included here instead of a
// separate fetch.
type RegistrationOrder = {
  id: string;
  status: "PAID" | "CANCEL_PENDING" | "CANCELLED";
  totalPaise: number;
  refundInitiatedPaise: number | null;
  cancellable: boolean;
};

type Registration = {
  id: string;
  fullName: string;
  mobile: string;
  corporateEmail: string | null;
  linkedinUrl: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CHECKED_IN";
  uniqueCode: string;
  createdAt: string;
  order: RegistrationOrder | null;
};

function toDateInputValue(d: string | null): string {
  if (!d) return "";
  // datetime-local wants "YYYY-MM-DDTHH:mm" in local time.
  const date = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EventRegistrationPanel({
  campaign,
  enabled,
  onToggle,
  onSaved,
  otpConfigured = true,
}: {
  campaign: EventRegistrationCampaign;
  enabled: boolean;
  onToggle: (next: boolean) => Promise<void> | void;
  onSaved: () => void;
  /** False when this deployment has no Firebase phone-auth credentials, in
   *  which case turning OTP on would break registration for every customer. */
  otpConfigured?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [bannerUrl, setBannerUrl] = useState(campaign.eventBannerUrl);
  const [description, setDescription] = useState(campaign.eventDescription || "");
  const [ageEnabled, setAgeEnabled] = useState(campaign.eventAgeFieldEnabled);
  const [otpRequired, setOtpRequired] = useState(campaign.otpVerificationRequired);
  const [customFields, setCustomFields] = useState<EventCustomField[]>(
    // Back-compat: rows saved before field types existed have no `type` — default TEXT.
    (campaign.eventCustomFields || []).map((f) => ({ ...f, type: f.type ?? "TEXT" }))
  );
  const [maxRegistrations, setMaxRegistrations] = useState(
    campaign.eventMaxRegistrations != null ? String(campaign.eventMaxRegistrations) : ""
  );
  const [maxAttendeesPerReg, setMaxAttendeesPerReg] = useState(
    campaign.eventMaxAttendeesPerRegistration != null ? String(campaign.eventMaxAttendeesPerRegistration) : ""
  );
  const [bookingBannerUrl, setBookingBannerUrl] = useState(campaign.eventBookingBannerUrl);
  const [startDate, setStartDate] = useState(toDateInputValue(campaign.startDate));
  const [endDate, setEndDate] = useState(toDateInputValue(campaign.endDate));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<Registration[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const [reminderMsg, setReminderMsg] = useState<string | null>(null);

  const registrationUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/campaign/${campaign.code}/event/register`
      : `/campaign/${campaign.code}/event/register`;

  function copyRegistrationLink() {
    navigator.clipboard.writeText(registrationUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  const [decidingId, setDecidingId] = useState<string | null>(null);

  async function loadRegistrations() {
    const res = await fetch(`/api/campaigns/${campaign.id}/registrations`);
    const data = await res.json();
    setRegistrations(data.registrations || []);
  }

  useEffect(() => {
    if (enabled) loadRegistrations();
  }, [campaign.id, enabled]);

  async function handleImport(file: File) {
    setImporting(true);
    setImportMsg(null);
    setImportErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/campaigns/${campaign.id}/registrations/import`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportErr(Array.isArray(data.details) ? data.details.join(" ") : data.error || "Import failed.");
        return;
      }
      setImportMsg(
        `Registered ${data.created} guest${data.created === 1 ? "" : "s"}` +
          (data.skipped ? `, skipped ${data.skipped} already registered` : "") +
          `. Passes sent: ${data.sent}${data.failed ? `, failed ${data.failed}` : ""}.`
      );
      await loadRegistrations();
    } catch {
      setImportErr("Import failed — please try again.");
    } finally {
      setImporting(false);
    }
  }

  async function handleSendReminder() {
    setReminding(true);
    setReminderMsg(null);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/registrations/reminder`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReminderMsg(data.error || "Could not send reminder.");
        return;
      }
      setReminderMsg(
        data.message || `Reminder sent to ${data.sent} registrant${data.sent === 1 ? "" : "s"}${data.failed ? `, ${data.failed} failed` : ""}.`
      );
    } catch {
      setReminderMsg("Could not send reminder — please try again.");
    } finally {
      setReminding(false);
    }
  }

  async function decide(registrationId: string, action: "APPROVE" | "REJECT") {
    setDecidingId(registrationId);
    try {
      await fetch(`/api/campaigns/${campaign.id}/registrations/${registrationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await loadRegistrations();
    } finally {
      setDecidingId(null);
    }
  }

  // "Cancel & Refund" — staff cancelling a paid booking on the customer's
  // behalf (e.g. a phone request). Same lib/refunds.ts#cancelOrder as the
  // customer's own self-service button on their ticket page; this just
  // calls it through the admin-gated route instead.
  const [cancelTarget, setCancelTarget] = useState<{ registrationId: string; orderId: string; fullName: string; totalPaise: number } | null>(
    null
  );
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function confirmCancelOrder() {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/orders/${cancelTarget.orderId}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelError(data.error || "Could not cancel this booking.");
        return;
      }
      setCancelTarget(null);
      await loadRegistrations();
    } finally {
      setCancelling(false);
    }
  }

  async function handleToggle(next: boolean) {
    setBusy(true);
    try {
      await onToggle(next);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setError(null);

    let maxRegistrationsValue: number | null = null;
    if (maxRegistrations.trim()) {
      const parsed = Number(maxRegistrations);
      if (!Number.isInteger(parsed) || parsed < 1) {
        setError("Max registrations must be a whole number of 1 or more (or left blank for unlimited).");
        return;
      }
      maxRegistrationsValue = parsed;
    }

    let maxAttendeesValue: number | null = null;
    if (maxAttendeesPerReg.trim()) {
      const parsed = Number(maxAttendeesPerReg);
      if (!Number.isInteger(parsed) || parsed < 1) {
        setError("Max attendees per registration must be a whole number of 1 or more (or left blank for no limit).");
        return;
      }
      maxAttendeesValue = parsed;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventBannerUrl: bannerUrl,
          eventDescription: description,
          eventAgeFieldEnabled: ageEnabled,
          otpVerificationRequired: otpRequired,
          eventCustomFields: customFields.filter((f) => f.label.trim()),
          eventMaxRegistrations: maxRegistrationsValue,
          eventMaxAttendeesPerRegistration: maxAttendeesValue,
          eventBookingBannerUrl: bookingBannerUrl,
          startDate: startDate || null,
          endDate: endDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save.");
        return;
      }
      setSaved(true);
      onSaved();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const pendingCount = registrations?.filter((r) => r.status === "PENDING").length ?? 0;
  const checkedInCount = registrations?.filter((r) => r.status === "CHECKED_IN").length ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-xl2 border border-mist-200 bg-white p-5">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink-900">Event Registration</h3>
          <p className="mt-1 max-w-xl text-xs text-ink-500">
            A self-service registration page for participants — banner, description, and dates, plus a dynamic
            field set. Each successful registration gets a single-use QR code + unique check-in code.
          </p>
        </div>
        <Toggle checked={enabled} onChange={handleToggle} disabled={busy} />
      </div>

      {enabled && (
        <>
          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="font-display text-sm font-semibold text-ink-900">Registration Link</h4>
            <p className="mt-1 text-xs text-ink-500">Share this with participants, or download the QR code for print/signage.</p>

            {campaign.status !== "LIVE" && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-gold-400/10 px-3.5 py-2.5 text-xs text-gold-700">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                This event is still in Draft — the link won't work for participants until you toggle Go Live at
                the top of this page.
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-mist-200 bg-mist-50 px-3.5 py-2.5">
                <Link2 className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                <span className="truncate font-mono text-xs text-ink-700">{registrationUrl}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={copyRegistrationLink}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
                <a href={registrationUrl} target="_blank" rel="noreferrer">
                  <Button variant="secondary" size="sm">
                    <ExternalLink className="h-3.5 w-3.5" /> Open
                  </Button>
                </a>
                <a href={`/api/campaigns/${campaign.id}/event/qrcode?download=1`} download>
                  <Button variant="secondary" size="sm">
                    <QrCode className="h-3.5 w-3.5" /> QR Code
                  </Button>
                </a>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Registered" value={registrations?.length ?? 0} icon={Users} accent="brand" />
            <StatCard label="Pending Approval" value={pendingCount} icon={ShieldCheck} accent="gold" />
            <StatCard label="Checked In" value={checkedInCount} icon={CheckCircle2} accent="success" />
          </div>

          <StaffAssignmentPanel
            campaignId={campaign.id}
            title="Venue check-in staff"
            description={
              <>
                Assign the staff who&apos;ll <span className="font-medium text-ink-700">scan registration QR codes at the door</span> to
                check attendees in. They sign in at <span className="font-mono text-ink-700">/staff</span> with their mobile + an SMS
                code, open <span className="font-medium text-ink-700">QR Scanner</span>, and only see events assigned here.
              </>
            }
          />

          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="font-display text-sm font-semibold text-ink-900">Bulk register guests</h4>
            <p className="mt-1 text-xs text-ink-500">
              Already have the contacts? Upload a sheet with <span className="font-medium text-ink-700">Name · Contact Number · Number of Guests</span> to
              register people yourself and WhatsApp each of them their Visitor Pass — instead of them registering one by one. Numbers already
              registered are skipped.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={`/api/campaigns/${campaign.id}/registrations/import`} download>
                <Button variant="secondary" size="sm">
                  <Download className="h-3.5 w-3.5" /> Download template
                </Button>
              </a>
              <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-mist-200 bg-white px-4 py-2 text-sm font-medium text-ink-800 transition-colors hover:bg-mist-50 ${importing ? "pointer-events-none opacity-60" : ""}`}>
                {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {importing ? "Importing…" : "Upload sheet"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={importing}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImport(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {importMsg && <p className="mt-2 text-xs text-success">{importMsg}</p>}
            {importErr && <p className="mt-2 whitespace-pre-line text-xs text-danger">{importErr}</p>}

            <div className="mt-5 border-t border-mist-100 pt-4">
              <h4 className="font-display text-sm font-semibold text-ink-900">Send reminder</h4>
              <p className="mt-1 text-xs text-ink-500">
                Send a WhatsApp reminder to <span className="font-medium text-ink-700">all current registrants</span> that the event is starting
                soon (uses the event date to say how long until it starts).
              </p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={handleSendReminder} loading={reminding}>
                <Clock className="h-3.5 w-3.5" /> Send reminder now
              </Button>
              {reminderMsg && <p className="mt-2 text-xs text-ink-600">{reminderMsg}</p>}
            </div>
          </div>

          <div className="rounded-xl2 border border-mist-200 bg-white p-5">
            <h4 className="font-display text-sm font-semibold text-ink-900">Registration Page Setup</h4>

            <div className="mt-4">
              <MediaUploadStep
                campaignId={campaign.id}
                kind="eventBanner"
                title="Event banner"
                description="Shown at the top of the public registration page."
                existingUrl={bannerUrl}
                existingType={bannerUrl ? "IMAGE" : null}
                onUploaded={(url) => setBannerUrl(url)}
              />
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this event about?"
                rows={3}
                className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Start date &amp; time</label>
                <Input type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">End date &amp; time</label>
                <Input type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Max Registrations</label>
              <Input
                type="number"
                min={1}
                inputMode="numeric"
                value={maxRegistrations}
                onChange={(e) => setMaxRegistrations(e.target.value)}
                placeholder="Unlimited"
                className="max-w-[180px]"
              />
              <p className="mt-1.5 text-[11px] text-ink-500">
                {registrations !== null && (
                  <>
                    {registrations.length} registered so far
                    {maxRegistrations.trim() ? ` of ${maxRegistrations.trim()}` : ""}.{" "}
                  </>
                )}
                Leave blank for unlimited. Editable any time — once the limit is reached, the public page shows
                "Registration is closed."
              </p>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Max people per registration</label>
              <Input
                type="number"
                min={1}
                inputMode="numeric"
                value={maxAttendeesPerReg}
                onChange={(e) => setMaxAttendeesPerReg(e.target.value)}
                placeholder="No limit"
                className="max-w-[180px]"
              />
              <p className="mt-1.5 text-[11px] text-ink-500">
                The most attendees one person can register in a single submission (the &ldquo;Number of attendees&rdquo;
                field on the public form is capped at this). Leave blank for no limit.
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-mist-200 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-medium text-ink-700">Ask for Age</p>
                <p className="text-[11px] text-ink-500">Adds a required Age field to the registration form.</p>
              </div>
              <Toggle checked={ageEnabled} onChange={setAgeEnabled} />
            </div>

            <div className="mt-3 rounded-xl border border-mist-200 px-3.5 py-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
                  <div>
                    <p className="text-xs font-medium text-ink-800">Require OTP verification</p>
                    <p className="mt-0.5 text-[11px] text-ink-500">
                      {otpRequired
                        ? "Registrants confirm their mobile number with an SMS code before their registration is accepted."
                        : "Registrations submit directly from Name, Mobile and Email — no SMS code step."}
                    </p>
                  </div>
                </div>
                <Toggle checked={otpRequired} onChange={setOtpRequired} label="Require OTP verification" />
              </div>

              {otpRequired && !otpConfigured && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2.5 text-[11px] text-danger">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="font-semibold">Firebase phone auth isn&apos;t configured on this server</span>, so no SMS can be sent.
                    Saving this on would leave every registrant stuck at the code step. Add the{" "}
                    <code className="font-mono">FIREBASE_*</code> and <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> environment
                    variables (see <code className="font-mono">.env.example</code>) before enabling it.
                  </span>
                </div>
              )}

              {otpRequired && otpConfigured && (
                <p className="mt-2.5 border-t border-mist-200 pt-2.5 text-[11px] text-ink-500">
                  Verification is enforced on the server, so a registration can&apos;t be submitted without a confirmed number. Customers
                  already signed in to the storefront skip this — their number was verified when they logged in.
                </p>
              )}
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-ink-600">
                Additional fields{" "}
                <span className="font-normal text-ink-500">(Name and Contact Number are always collected)</span>
              </p>
              <EventCustomFieldsEditor fields={customFields} onChange={setCustomFields} />
            </div>

            {/* The "Payment / Ticket Selection Embed Code" field used to sit
                here. It's been removed: ticketing is now native to this
                platform (Tickets tab — types, phases, GST, coupons, seating
                layout), so pasting a third-party payment widget is no longer
                the intended path. The booking banner stays, because it's shown
                above ticket selection on the registration page regardless of
                which ticketing path an event uses. */}
            <div className="mt-4 border-t border-mist-200 pt-4">
              <MediaUploadStep
                campaignId={campaign.id}
                kind="eventBookingBanner"
                title="Booking page top banner"
                description="Shown above ticket selection on the registration page. Recommended: 1600 × 200 px (8:1 horizontal), JPG or PNG."
                existingUrl={bookingBannerUrl}
                existingType={bookingBannerUrl ? "IMAGE" : null}
                onUploaded={(url) => setBookingBannerUrl(url)}
              />
            </div>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div className="mt-5 flex justify-end border-t border-mist-200 pt-4">
              <Button onClick={handleSave} loading={saving} variant={saved ? "secondary" : "primary"}>
                {saved ? (
                  <>
                    <Check className="h-4 w-4" /> Saved
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save Registration Setup
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="rounded-xl2 border border-mist-200 bg-white">
            <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
              <h4 className="font-display text-sm font-semibold text-ink-900">Registrations</h4>
              <div className="flex gap-2">
                <a href={`/api/campaigns/${campaign.id}/registrations/export?format=csv`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                </a>
                <a href={`/api/campaigns/${campaign.id}/registrations/export?format=xlsx`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </a>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-3 py-3 font-medium">Mobile</th>
                    <th className="px-3 py-3 font-medium">Corporate Email</th>
                    <th className="px-3 py-3 font-medium">Code</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-3 py-3 font-medium">Registered</th>
                    <th className="px-3 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {!registrations || registrations.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-xs text-ink-500">
                        {registrations === null ? "Loading…" : "No registrations yet."}
                      </td>
                    </tr>
                  ) : (
                    registrations.map((r) => (
                      <tr key={r.id} className="border-b border-mist-100 last:border-0">
                        <td className="px-5 py-3 font-medium text-ink-900">{r.fullName}</td>
                        <td className="px-3 py-3 text-ink-600">{r.mobile}</td>
                        <td className="px-3 py-3 text-ink-600">{r.corporateEmail || "—"}</td>
                        <td className="px-3 py-3 font-mono text-xs text-ink-600">
                          {r.status === "PENDING" || r.status === "REJECTED" ? "—" : r.uniqueCode}
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            tone={
                              r.status === "CHECKED_IN"
                                ? "live"
                                : r.status === "APPROVED"
                                  ? "neutral"
                                  : r.status === "REJECTED"
                                    ? "danger"
                                    : "gold"
                            }
                          >
                            {r.status === "CHECKED_IN"
                              ? "Checked In"
                              : r.status === "APPROVED"
                                ? "Approved"
                                : r.status === "REJECTED"
                                  ? "Rejected"
                                  : "Pending"}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-ink-600">{format(new Date(r.createdAt), "dd MMM, HH:mm")}</td>
                        <td className="px-3 py-3">
                          {r.status === "PENDING" ? (
                            // Reject is only ever offered here for a
                            // genuinely PENDING review — registrations are
                            // auto-approved on creation (see the register
                            // route), and once APPROVED they stay that way.
                            // There is deliberately no manual "reject an
                            // approved registration" action any more: the
                            // only way off Approved is cancelling the paid
                            // booking below (with the usual
                            // refund-minus-gateway-fee terms), not an admin
                            // override.
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={decidingId === r.id}
                                onClick={() => decide(r.id, "APPROVE")}
                              >
                                <Check className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={decidingId === r.id}
                                onClick={() => decide(r.id, "REJECT")}
                              >
                                <X className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </div>
                          ) : r.order?.cancellable ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setCancelTarget({ registrationId: r.id, orderId: r.order!.id, fullName: r.fullName, totalPaise: r.order!.totalPaise })
                              }
                            >
                              <Undo2 className="h-3.5 w-3.5" /> Cancel & Refund
                            </Button>
                          ) : r.order?.status === "CANCELLED" ? (
                            <span className="flex items-center gap-1 text-xs text-ink-400">
                              <Undo2 className="h-3 w-3" /> Cancelled
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-xs text-ink-400">
                              <Clock className="h-3 w-3" /> —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal open={!!cancelTarget} onClose={() => (cancelling ? null : setCancelTarget(null))} title={`Cancel ${cancelTarget?.fullName ?? ""}'s booking?`}>
        <div className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
            <span>
              Their ticket(s) will be voided immediately and can no longer be used at the door.{" "}
              {cancelTarget?.totalPaise ? (
                <>
                  They&apos;ll be refunded to their original payment method, minus the platform&apos;s configured gateway fee (Admin →
                  Settings → Cancellations &amp; Refunds).
                </>
              ) : (
                "This booking was free, so there's no refund to process."
              )}
            </span>
          </div>

          {cancelError && (
            <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {cancelError}
            </div>
          )}

          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1 justify-center" onClick={() => setCancelTarget(null)} disabled={cancelling}>
              Never Mind
            </Button>
            <Button variant="danger" className="flex-1 justify-center" loading={cancelling} onClick={confirmCancelOrder}>
              <Undo2 className="h-4 w-4" /> Cancel & Refund
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
