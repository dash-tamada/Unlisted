import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isOtpConfigured } from "@/lib/otp-availability";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { del } from "@vercel/blob";
import { resolveActor, requireOrganizationAccess, CAPABILITIES, hasCapability, APPROVAL_STATUSES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { isActivityCategory } from "@/lib/activity-categories";
import { normalizeActivityFormConfig } from "@/lib/activity-form";
import { normalizeRegistrationFields } from "@/lib/registration-form";
import { normalizePassSponsors, normalizePassStringList } from "@/lib/event-pass";
import { ensureFotoowlGallery } from "@/lib/fotoowl-sync";
import { hasSameRequestOrigin } from "@/lib/request-origin";

export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !(await requireOrganizationAccess(actor, params.id))) {
    return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
  }

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id: params.id },
      include: {
        _count: {
          select: { participants: true, questions: true, walkIns: true, eventRegistrations: true, staffAssignments: true },
        },
        questions: { orderBy: { order: "asc" } },
      },
    });
    if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

    // Surfaced so the Event Registration tab can warn before an admin turns
    // OTP on in a deployment where Firebase phone auth was never configured.
    return NextResponse.json({ campaign, otpConfigured: isOtpConfigured() });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load this campaign.");
  }
}

// Fields whose change on an already-APPROVED org-owned event demotes it back
// to PENDING_REAPPROVAL (spec section 15) — the ones the spec calls out as
// "important": identity, schedule, venue, and organizer info. Ticket
// pricing/capacity live on TicketType/TicketPhase, not here, and are handled
// separately by those routes (see lib/tickets.ts's own PATCH handlers) —
// this list only covers fields this route itself can change.
const REAPPROVAL_TRIGGER_FIELDS = ["name", "startDate", "endDate", "venue", "city", "propertyLocationName", "organizerName"] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasSameRequestOrigin(req)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to edit events." }, { status: 403 });
    }
    if (!(await requireOrganizationAccess(actor, params.id))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
  }

  const existing = await prisma.campaign.findUnique({ where: { id: params.id }, select: { organizationId: true, approvalStatus: true } });
  if (!existing) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  // Soft delete — removes the row from every listing (admin + storefront, via
  // the deletedAt: null filter in EVENTS_ONLY/ACTIVITIES_ONLY) while its
  // collected participant/walk-in data survives in Master Data. Used for the
  // competition delete on the On Ground Activities screen.
  if (body.softDelete === true) {
    data.deletedAt = new Date();
  }

  if (typeof body.name === "string" && body.name.trim().length >= 3) {
    data.name = body.name.trim();
  }
  if (body.type === "QUIZ" || body.type === "SPIN_WHEEL") {
    data.type = body.type;
  }
  if (typeof body.competitionEnabled === "boolean") data.competitionEnabled = body.competitionEnabled;
  // Set when an event is added from the On Ground Activities screen, so the
  // row lands under the tab it was added from. Validated against the
  // catalog in lib/activity-categories.ts — an unknown value is ignored
  // rather than written, so this can never park a row in a tab that has no
  // UI to reach it.
  if (isActivityCategory(body.activityCategory)) data.activityCategory = body.activityCategory;
  if (typeof body.activityEnabled === "boolean") data.activityEnabled = body.activityEnabled;
  // Normalised on the way in as well as on the way out — the builder is the
  // only writer today, but this is a public-ish PATCH and an arbitrary blob
  // should never reach the column.
  if (body.activityFormConfig !== undefined) {
    data.activityFormConfig = normalizeActivityFormConfig(body.activityFormConfig);
  }
  // Dual-Screen Spin Wheel toggle (spec section 1) — off by default on
  // every campaign, only ever flipped by this explicit save.
  if (typeof body.externalScreenEnabled === "boolean") data.externalScreenEnabled = body.externalScreenEnabled;
  if (typeof body.startDurationSeconds === "number") {
    data.startDurationSeconds = Math.max(1, Math.min(30, Math.round(body.startDurationSeconds)));
  }
  if (typeof body.startMediaUrl === "string") data.startMediaUrl = body.startMediaUrl;
  if (body.startMediaType === "IMAGE" || body.startMediaType === "VIDEO") data.startMediaType = body.startMediaType;
  if (typeof body.landingMediaUrl === "string") data.landingMediaUrl = body.landingMediaUrl;
  if (body.landingMediaType === "IMAGE" || body.landingMediaType === "VIDEO") data.landingMediaType = body.landingMediaType;
  if (typeof body.musicUrl === "string" || body.musicUrl === null) data.musicUrl = body.musicUrl;
  if (typeof body.musicDurationSeconds === "number") {
    data.musicDurationSeconds = Math.max(1, Math.min(600, Math.round(body.musicDurationSeconds)));
  } else if (body.musicDurationSeconds === null) {
    data.musicDurationSeconds = null;
  }

  // Landing microsite content — all optional, all nullable so a field can be cleared.
  const stringOrNullFields = [
    "organizerName",
    "subtitle",
    "description",
    "themeColor",
    "ctaText",
    "category",
    "venue",
    "venueLink",
    "city",
    "durationLabel",
    "ageGroup",
    "language",
    "genre",
    "bestSuitedFor",
    "propertyLocationName",
    "propertyLocationAddress",
  ] as const;
  for (const field of stringOrNullFields) {
    const value = body[field];
    if (typeof value === "string") data[field] = value.trim() || null;
    else if (value === null) data[field] = null;
  }
  if (typeof body.estimatedMinutes === "number") {
    data.estimatedMinutes = Math.max(1, Math.min(180, Math.round(body.estimatedMinutes)));
  } else if (body.estimatedMinutes === null) {
    data.estimatedMinutes = null;
  }
  if (typeof body.startDate === "string" || body.startDate === null) {
    data.startDate = body.startDate ? parseISTDateTimeLocal(body.startDate) : null;
  }
  if (typeof body.endDate === "string" || body.endDate === null) {
    data.endDate = body.endDate ? parseISTDateTimeLocal(body.endDate) : null;
  }
  const jsonOrNullFields = ["prizes", "rules", "faq", "footerLinks", "wheelSegments", "tags"] as const;
  for (const field of jsonOrNullFields) {
    const value = body[field];
    if (Array.isArray(value)) data[field] = value.length ? value : null;
    else if (value === null) data[field] = null;
  }
  if (typeof body.maxParticipants === "number") {
    data.maxParticipants = Math.max(1, Math.round(body.maxParticipants));
  } else if (body.maxParticipants === null) {
    data.maxParticipants = null;
  }

  // Campaign-wide OTP switch, plus Walk-in Data Collection / Event
  // Registration feature toggles + config.
  if (typeof body.otpVerificationRequired === "boolean") data.otpVerificationRequired = body.otpVerificationRequired;
  if (typeof body.walkInEnabled === "boolean") data.walkInEnabled = body.walkInEnabled;
  if (typeof body.eventRegistrationEnabled === "boolean") data.eventRegistrationEnabled = body.eventRegistrationEnabled;
  if (typeof body.eventAgeFieldEnabled === "boolean") data.eventAgeFieldEnabled = body.eventAgeFieldEnabled;
  if (typeof body.eventBannerUrl === "string" || body.eventBannerUrl === null) {
    data.eventBannerUrl = body.eventBannerUrl || null;
  }
  if (typeof body.spotlightImageUrl === "string" || body.spotlightImageUrl === null) {
    data.spotlightImageUrl = body.spotlightImageUrl || null;
  }
  if (typeof body.eventDescription === "string") data.eventDescription = body.eventDescription.trim() || null;
  else if (body.eventDescription === null) data.eventDescription = null;
  if (body.eventType === "TICKETED" || body.eventType === "REGISTRATION") {
    data.eventType = body.eventType;
  }
  if (Array.isArray(body.eventCustomFields)) {
    // Normalize to the typed {id,label,type,required} shape, dropping anything
    // malformed, so a bad client payload can't persist junk fields.
    const normalized = normalizeRegistrationFields(body.eventCustomFields);
    data.eventCustomFields = normalized.length ? normalized : null;
  } else if (body.eventCustomFields === null) {
    data.eventCustomFields = null;
  }
  if (Array.isArray(body.walkInCustomFields)) {
    data.walkInCustomFields = body.walkInCustomFields.length ? body.walkInCustomFields : null;
  } else if (body.walkInCustomFields === null) {
    data.walkInCustomFields = null;
  }
  if (typeof body.eventMaxRegistrations === "number") {
    data.eventMaxRegistrations = Math.max(1, Math.round(body.eventMaxRegistrations));
  } else if (body.eventMaxRegistrations === null) {
    data.eventMaxRegistrations = null;
  }
  // REGISTRATION "max people count" — the largest party size one registrant may register.
  if (typeof body.eventMaxAttendeesPerRegistration === "number") {
    data.eventMaxAttendeesPerRegistration = Math.max(1, Math.round(body.eventMaxAttendeesPerRegistration));
  } else if (body.eventMaxAttendeesPerRegistration === null) {
    data.eventMaxAttendeesPerRegistration = null;
  }
  // R2-11: eventRegistrationEmbedCode used to be writable here — an
  // Event Partner-controlled field that components/public/EventDeskEmbed.tsx
  // fed into a live <script src>/<iframe> injector. Nothing renders that
  // component today (removed alongside lib/embed-code.ts), so the write
  // path is removed too rather than left as a dormant script-injection
  // surface for whoever re-wires the feature next.
  if (typeof body.eventBookingBannerUrl === "string" || body.eventBookingBannerUrl === null) {
    data.eventBookingBannerUrl = body.eventBookingBannerUrl || null;
  }

  // Event details page — wide 16:9 hero image, Free/Paid price label, and
  // the "Filling Fast" badge. See schema.prisma for why isPaid/priceAmount
  // are display-only and don't touch registration.
  if (typeof body.eventDetailBannerUrl === "string" || body.eventDetailBannerUrl === null) {
    data.eventDetailBannerUrl = body.eventDetailBannerUrl || null;
  }
  if (typeof body.isPaid === "boolean") data.isPaid = body.isPaid;
  if (typeof body.priceAmount === "number") {
    data.priceAmount = Math.max(0, Math.round(body.priceAmount));
  } else if (body.priceAmount === null) {
    data.priceAmount = null;
  }
  if (typeof body.fillingFast === "boolean") data.fillingFast = body.fillingFast;
  // Storefront visibility switch (independent of Go Live) — see schema.
  if (typeof body.storefrontVisible === "boolean") data.storefrontVisible = body.storefrontVisible;

  // --- Premium Pass (presentation-only) — see lib/event-pass.ts. Every field
  // is optional; only the ones present in the payload are written, so the
  // designer can PATCH a single field without clobbering the rest.
  if (typeof body.passEnabled === "boolean") data.passEnabled = body.passEnabled;
  for (const field of ["passTheme", "passLogoUrl", "passTagline", "passValidityLabel", "passFooterNote"] as const) {
    const value = (body as Record<string, unknown>)[field];
    if (typeof value === "string") data[field] = value.trim() || null;
    else if (value === null) data[field] = null;
  }
  if (Array.isArray(body.passCategoryTags)) data.passCategoryTags = normalizePassStringList(body.passCategoryTags);
  else if (body.passCategoryTags === null) data.passCategoryTags = [];
  if (Array.isArray(body.passAccessItems)) data.passAccessItems = normalizePassStringList(body.passAccessItems);
  else if (body.passAccessItems === null) data.passAccessItems = [];
  if (Array.isArray(body.passSponsors)) {
    const sponsors = normalizePassSponsors(body.passSponsors);
    data.passSponsors = sponsors.length ? sponsors : null;
  } else if (body.passSponsors === null) {
    data.passSponsors = null;
  }

  // Spec section 15: editing an "important" field on an org-owned event that
  // was already APPROVED demotes it back to PENDING_REAPPROVAL — Go Live
  // stays on and ticket sales are NOT interrupted (matching the "optionally"
  // wording; salesPaused is the explicit override for anyone who wants that),
  // but a platform Admin needs to review the change before the event can be
  // approved fresh again. Never applies to a platform-owned campaign
  // (organizationId null) — approval simply doesn't exist for those.
  if (existing.organizationId && existing.approvalStatus === APPROVAL_STATUSES.APPROVED) {
    const touchedImportantField = REAPPROVAL_TRIGGER_FIELDS.some((f) => Object.prototype.hasOwnProperty.call(data, f));
    if (touchedImportantField) {
      data.approvalStatus = APPROVAL_STATUSES.PENDING_REAPPROVAL;
    }
  }

  try {
    let campaign = await prisma.campaign.update({
      where: { id: params.id },
      data,
    });
    if (campaign.fotoowlSyncStatus === "QUEUED") {
      try {
        await ensureFotoowlGallery(campaign.id);
        campaign = (await prisma.campaign.findUnique({ where: { id: campaign.id } })) || campaign;
      } catch { /* Keep the event saved; sync will resume from its durable status. */ }
    }

    if (data.approvalStatus === APPROVAL_STATUSES.PENDING_REAPPROVAL) {
      await writeAuditLog({
        actor,
        action: "EVENT_PENDING_REAPPROVAL",
        entityType: "Campaign",
        entityId: campaign.id,
        campaignId: campaign.id,
        before: { approvalStatus: APPROVAL_STATUSES.APPROVED },
        after: { approvalStatus: APPROVAL_STATUSES.PENDING_REAPPROVAL, changedFields: REAPPROVAL_TRIGGER_FIELDS.filter((f) => Object.prototype.hasOwnProperty.call(data, f)) },
      });
    }

    return NextResponse.json({ campaign });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save changes. Please try again.");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to delete events." }, { status: 403 });
    }
    if (!(await requireOrganizationAccess(actor, params.id))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  // GO-03: a hard delete cascades to Order/Ticket/Refund/CouponRedemption/
  // EventRegistration (all ON DELETE CASCADE on campaignId), which would
  // destroy the financial record of real sales — including orders already
  // issued a GST invoice number. Refuse when any order represents a real
  // transaction and steer the caller to the soft delete instead
  // (PATCH { softDelete: true }, which sets deletedAt and hides the event
  // from every listing while preserving its data).
  const financialOrderCount = await prisma.order.count({
    where: { campaignId: params.id, status: { in: ["PAID", "CANCEL_PENDING", "CANCELLED", "REFUNDED"] } },
  });
  if (financialOrderCount > 0) {
    return NextResponse.json(
      {
        error:
          "This event has paid or refunded bookings and can't be permanently deleted — its sales and invoice records must be kept. Archive it instead.",
        reason: "HAS_FINANCIAL_RECORDS",
        canSoftDelete: true,
      },
      { status: 409 }
    );
  }

  // R2-09: PENDING/PAYMENT_INITIATED orders are exactly the ones where a
  // customer may have the Razorpay sheet open right now. Deleting the
  // campaign out from under one cascades the order away before the webhook
  // arrives — Razorpay still captures the money, the webhook then finds no
  // order to finalize, and it silently no-ops: payment taken, no order, no
  // ticket, nothing left to refund against.
  const inFlightOrderCount = await prisma.order.count({
    where: { campaignId: params.id, status: { in: ["PENDING", "PAYMENT_INITIATED"] } },
  });
  if (inFlightOrderCount > 0) {
    return NextResponse.json(
      {
        error:
          "This event has a payment in progress and can't be deleted right now — please try again in a few minutes.",
        reason: "HAS_IN_FLIGHT_PAYMENTS",
      },
      { status: 409 }
    );
  }

  try {
    await prisma.campaign.delete({ where: { id: params.id } });
  } catch (err) {
    // Was previously unhandled — a failure here returned Next's generic 500,
    // which the admin UI silently swallowed. Surface the real reason instead.
    console.error("[campaign delete] failed", params.id, err);
    return prismaErrorResponse(err, "Could not delete this event.");
  }

  // Best-effort cleanup of the campaign's uploaded media blobs.
  const urls = [
    campaign.startMediaUrl,
    campaign.landingMediaUrl,
    campaign.musicUrl,
    campaign.logoUrl,
    campaign.wheelImageUrl,
    campaign.eventBannerUrl,
    campaign.eventDetailBannerUrl,
    campaign.eventBookingBannerUrl,
  ].filter((url): url is string => !!url);
  if (urls.length) {
    try {
      await del(urls);
    } catch {
      // non-fatal — orphaned blobs don't block the campaign delete
    }
  }

  return NextResponse.json({ success: true });
}
