import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession, requireStaffAssignment } from "@/lib/staff-auth";
import { checkinSchema } from "@/lib/validators";
import { CAPABILITIES, hasCapability, requireGateAccess, requireOrganizationAccess, type Actor } from "@/lib/permissions";
import { recordAnalyticsEventSafe } from "@/lib/analytics";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const actor: Actor = { kind: "staff", staffUser: staff };

  // Access to this campaign's check-in tools: either the classic
  // per-campaign StaffAssignment (unchanged — every account that predates
  // the Event Partner org model, and every ADMIN/STAFF assigned that way,
  // keeps working exactly as before), or — for accounts created under the
  // newer org model (Event Partner / Partner Admin / Staff / Gate Staff),
  // which never get a StaffAssignment row — the SCAN_TICKETS or
  // MANAGE_CHECKIN capability plus that account's organization actually
  // owning this campaign.
  const legacyAssigned = await requireStaffAssignment(staff.id, params.id);
  const orgAllowed =
    !legacyAssigned &&
    (hasCapability(actor, CAPABILITIES.SCAN_TICKETS) || hasCapability(actor, CAPABILITIES.MANAGE_CHECKIN)) &&
    (await requireOrganizationAccess(actor, params.id));
  if (!legacyAssigned && !orgAllowed) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter or scan a valid code." }, { status: 400 });
  }
  const code = parsed.data.code.trim().toUpperCase();

  // Native (Razorpay-purchased) tickets use the same code alphabet/length
  // as EventRegistration codes (see lib/event-code.ts) but live in a
  // separate table — try Ticket first (cheap unique-indexed lookup) so
  // scanning a ticket QR at the gate works, then fall back to the existing
  // EventRegistration path completely unchanged below.
  const ticket = await prisma.ticket.findUnique({
    where: { uniqueCode: code },
    include: { order: { include: { reservation: true } } },
  });
  if (ticket && ticket.campaignId === params.id) {
    const analyticsSessionId = ticket.order.reservation?.sessionId ?? `order:${ticket.orderId}`;

    // Every attempt to scan a ticket is logged, success or not — a report
    // built only from CHECKIN_SUCCESS can't tell "nobody scanned" apart
    // from "people scanned but were rejected" (wrong gate, already used,
    // voided/refunded).
    await recordAnalyticsEventSafe({
      campaignId: params.id,
      eventType: ANALYTICS_EVENT_TYPES.QR_SCANNED,
      sessionId: analyticsSessionId,
      orderId: ticket.orderId,
      ticketPhaseId: ticket.ticketPhaseId,
      metadata: { ticketId: ticket.id },
    });

    if (ticket.status === "VOID" || ticket.status === "REFUNDED") {
      return NextResponse.json(
        { error: "This ticket is no longer valid (voided or refunded).", status: "NOT_APPROVED" },
        { status: 409 }
      );
    }

    if (ticket.status === "CHECKED_IN") {
      return NextResponse.json(
        {
          error: "This ticket has already been used.",
          status: "ALREADY_USED",
          registration: {
            fullName: ticket.order.buyerName,
            mobile: ticket.order.buyerMobile,
            checkedInAt: ticket.checkedInAt,
            checkedInByName: ticket.checkedInByName,
          },
        },
        { status: 409 }
      );
    }

    // Gate scoping (spec section 8): only restricts GATE_STAFF, and only
    // when this ticket was actually issued against a specific gate — a
    // ticket type with no gate configured can be checked in by anyone with
    // check-in access to the campaign, same as before gates existed.
    if (ticket.gateId && !(await requireGateAccess(actor, ticket.gateId))) {
      return NextResponse.json(
        { error: "This ticket is for a different gate — you're not assigned to scan it here.", status: "NOT_APPROVED" },
        { status: 403 }
      );
    }

    // Same atomic conditional-update pattern as the EventRegistration path
    // below: only flips VALID -> CHECKED_IN if it's still VALID at the
    // moment of the write, so two staff scanning the same QR at once can't
    // both succeed.
    const result = await prisma.ticket.updateMany({
      where: { id: ticket.id, status: "VALID" },
      data: { status: "CHECKED_IN", checkedInAt: new Date(), checkedInByStaffId: staff.id, checkedInByName: staff.name },
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "This ticket has already been used.", status: "ALREADY_USED" }, { status: 409 });
    }

    await recordAnalyticsEventSafe({
      campaignId: params.id,
      eventType: ANALYTICS_EVENT_TYPES.CHECKIN_SUCCESS,
      sessionId: analyticsSessionId,
      orderId: ticket.orderId,
      ticketPhaseId: ticket.ticketPhaseId,
      metadata: { ticketId: ticket.id },
    });

    return NextResponse.json({
      success: true,
      status: "CHECKED_IN",
      registration: { fullName: ticket.order.buyerName, mobile: ticket.order.buyerMobile },
    });
  }

  if (!campaign.eventRegistrationEnabled) {
    return NextResponse.json({ error: "Event registration isn't enabled for this campaign." }, { status: 400 });
  }

  const registration = await prisma.eventRegistration.findUnique({ where: { uniqueCode: code } });
  if (!registration || registration.campaignId !== params.id) {
    return NextResponse.json({ error: "That code doesn't match a registration or ticket for this campaign.", status: "INVALID" }, { status: 404 });
  }

  if (registration.status === "CHECKED_IN") {
    return NextResponse.json(
      {
        error: "This code has already been used.",
        status: "ALREADY_USED",
        registration: {
          fullName: registration.fullName,
          mobile: registration.mobile,
          checkedInAt: registration.checkedInAt,
          checkedInByName: registration.checkedInByName,
        },
      },
      { status: 409 }
    );
  }

  if (registration.status === "PENDING") {
    return NextResponse.json(
      { error: "This registration hasn't been approved yet.", status: "NOT_APPROVED" },
      { status: 409 }
    );
  }
  if (registration.status === "REJECTED") {
    return NextResponse.json(
      { error: "This registration was rejected — it can't be checked in.", status: "NOT_APPROVED" },
      { status: 409 }
    );
  }

  // Conditional update: only flips APPROVED -> CHECKED_IN if it's still
  // APPROVED at the moment of the write. This is what actually makes the
  // code single-use under concurrent scans (two staff members scanning the
  // same QR at the same instant) rather than just the read-then-write above,
  // which alone would be a race condition.
  const result = await prisma.eventRegistration.updateMany({
    where: { id: registration.id, status: "APPROVED" },
    data: { status: "CHECKED_IN", checkedInAt: new Date(), checkedInByStaffId: staff.id, checkedInByName: staff.name },
  });

  if (result.count === 0) {
    return NextResponse.json(
      { error: "This code has already been used.", status: "ALREADY_USED" },
      { status: 409 }
    );
  }

  return NextResponse.json({
    success: true,
    status: "CHECKED_IN",
    registration: { fullName: registration.fullName, mobile: registration.mobile, age: registration.age },
  });
}
