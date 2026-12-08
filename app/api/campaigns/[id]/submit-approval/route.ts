import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor, requireOrganizationAccess, CAPABILITIES, hasCapability, APPROVAL_STATUSES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

/** Event Partner clicks "Submit for Approval" (spec section 7). Validates
 *  the required fields, then moves approvalStatus to PENDING_APPROVAL (or
 *  straight back to PENDING_APPROVAL from CHANGES_REQUESTED/REJECTED — a
 *  "resubmit" is just another submission, same route, same validation).
 *  Only meaningful for org-owned campaigns — a platform-owned campaign has
 *  no approval concept at all and this route 400s if called on one, rather
 *  than silently no-op-ing in a way that could confuse a caller. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to submit this event for approval." }, { status: 403 });
    }
    if (!(await requireOrganizationAccess(actor, params.id))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    include: { ticketTypes: { include: { phases: true } } },
  });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  if (!campaign.organizationId) {
    return NextResponse.json({ error: "This event doesn't require Super Admin approval." }, { status: 400 });
  }
  if (campaign.approvalStatus === APPROVAL_STATUSES.PENDING_APPROVAL) {
    return NextResponse.json({ error: "This event is already pending approval." }, { status: 400 });
  }

  // Required-field checklist (spec section 7). Reported all at once — the
  // whole point of "show exactly which fields need completion" is that the
  // partner doesn't have to click Submit repeatedly to discover each
  // missing field one at a time.
  const missing: string[] = [];
  if (!campaign.name || campaign.name.trim().length < 3) missing.push("Event Name");
  if (!campaign.category) missing.push("Event Category");
  if (!campaign.startDate) missing.push("Event Date / Start Time");
  if (!campaign.endDate) missing.push("End Time");
  if (!campaign.venue) missing.push("Venue");
  if (!campaign.city) missing.push("City");
  if (!campaign.eventBannerUrl && !campaign.eventDetailBannerUrl) missing.push("Event Banner");
  if (!campaign.eventDescription && !campaign.description) missing.push("Event Description");
  if (!campaign.organizerName) missing.push("Organizer Information");

  // "At least one ticket type if ticketing is enabled" — this campaign has
  // opted into native ticketing the moment it has any TicketType configured
  // at all; an event that never set one up (registration-only, or using an
  // external embed) isn't required to have one just to submit.
  if (campaign.ticketTypes.length > 0) {
    const hasSellableType = campaign.ticketTypes.some((t) => t.active && t.phases.length > 0);
    if (!hasSellableType) missing.push("At least one active ticket type with a pricing phase");
  }

  // GST info, only when the event has actually opted into charging it —
  // an event with both rates at 0 is a valid "no GST" configuration, not a
  // missing one (see the Campaign.cgstRateBp doc comment in schema.prisma).
  if ((campaign.cgstRateBp > 0 || campaign.sgstRateBp > 0) && !campaign.hsnSacCode) {
    missing.push("GST HSN/SAC Code");
  }

  if (missing.length > 0) {
    return NextResponse.json({ error: "Complete the following before submitting for approval.", missingFields: missing }, { status: 400 });
  }

  const wasResubmission = campaign.approvalStatus === APPROVAL_STATUSES.CHANGES_REQUESTED || campaign.approvalStatus === APPROVAL_STATUSES.REJECTED;

  const submittedByStaffId = actor.kind === "staff" ? actor.staffUser.id : null;
  const updated = await prisma.campaign.update({
    where: { id: params.id },
    data: {
      approvalStatus: APPROVAL_STATUSES.PENDING_APPROVAL,
      submittedAt: new Date(),
      submittedByStaffId,
      // The remark that got this event here (a Changes Requested note or a
      // rejection reason) stays visible on the campaign until Super Admin
      // acts again — clearing it here would erase context mid-review.
    },
  });

  await writeAuditLog({
    actor,
    action: wasResubmission ? "EVENT_RESUBMITTED" : "EVENT_SUBMITTED",
    entityType: "Campaign",
    entityId: updated.id,
    campaignId: updated.id,
    before: { approvalStatus: campaign.approvalStatus },
    after: { approvalStatus: APPROVAL_STATUSES.PENDING_APPROVAL },
  });

  return NextResponse.json({ campaign: updated, message: "Your event has been submitted for Super Admin approval." });
}
