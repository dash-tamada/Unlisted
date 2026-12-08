import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";
import { normalizeMobileKey } from "@/lib/coupon-math";

/** The signed-in customer's event registrations across every campaign,
 *  matched by mobile number (the shared identity between a storefront
 *  Customer account and an EventRegistration — registering for an event
 *  auto-creates/signs in the Customer for that same number, see the event
 *  register route). Newest first.
 *
 *  Also returns the customer's PAID native ticket orders (Order + Ticket
 *  rows from lib/tickets.ts — the ticket-types/phases checkout, distinct
 *  from the registration above). These used to be invisible here entirely:
 *  a registration is auto-approved the moment someone registers, well
 *  before they've picked a ticket type and paid (or confirmed a free
 *  ticket), so "Approved" on the registration was never proof a ticket was
 *  actually issued — and there was nowhere else to see one again after the
 *  in-memory checkout success screen was closed. Matched by customerId
 *  when the buyer was signed in at checkout, and by mobile number as a
 *  fallback for orders placed just before the session cookie was set. */
export async function GET(req: NextRequest) {
  const customer = await getCustomerSession(req);
  if (!customer) {
    return NextResponse.json({ signedIn: false, bookings: [], orders: [] }, { status: 401 });
  }

  const [registrations, orders] = await Promise.all([
    prisma.eventRegistration.findMany({
      // Event registrations are keyed by phone; an email+password account
      // with no mobile has none, so an unmatchable filter returns [].
      where: customer.mobile ? { mobile: customer.mobile } : { id: "" },
      orderBy: { createdAt: "desc" },
      include: {
        campaign: {
          select: {
            name: true,
            code: true,
            eventBannerUrl: true,
            landingMediaUrl: true,
            logoUrl: true,
            venue: true,
            startDate: true,
            endDate: true,
          },
        },
      },
    }),
    prisma.order.findMany({
      where: {
        status: "PAID",
        // R2-12: matched on the last-10-digit subscriber number rather than
        // an exact string against customer.mobile — buyerMobile is typed by
        // the buyer at checkout and, before this fix, was stored exactly as
        // typed, so an unnormalized legacy row ("9876543210" instead of
        // "+919876543210") silently failed to match here and vanished from
        // the buyer's own bookings list.
        OR: customer.mobile
          ? [{ customerId: customer.id }, { buyerMobile: { endsWith: normalizeMobileKey(customer.mobile) } }]
          : [{ customerId: customer.id }],
      },
      orderBy: { paidAt: "desc" },
      include: {
        campaign: {
          select: {
            name: true,
            code: true,
            eventBannerUrl: true,
            landingMediaUrl: true,
            logoUrl: true,
            venue: true,
            startDate: true,
            endDate: true,
          },
        },
        ticketPhase: { include: { ticketType: { select: { name: true } } } },
        tickets: { select: { id: true, status: true } },
      },
    }),
  ]);

  return NextResponse.json({
    signedIn: true,
    bookings: registrations.map((r) => ({
      id: r.id,
      fullName: r.fullName,
      status: r.status,
      uniqueCode: r.status === "APPROVED" || r.status === "CHECKED_IN" ? r.uniqueCode : null,
      createdAt: r.createdAt,
      campaign: {
        name: r.campaign.name,
        code: r.campaign.code,
        imageUrl: r.campaign.eventBannerUrl || r.campaign.landingMediaUrl || r.campaign.logoUrl,
        venue: r.campaign.venue,
        startDate: r.campaign.startDate,
        endDate: r.campaign.endDate,
      },
    })),
    orders: orders.map((o) => ({
      id: o.id,
      ticketTypeName: o.ticketPhase.ticketType.name,
      ticketCount: o.tickets.filter((t) => t.status !== "VOID").length,
      totalPaise: o.totalPaise,
      paidAt: o.paidAt,
      campaign: {
        name: o.campaign.name,
        code: o.campaign.code,
        imageUrl: o.campaign.eventBannerUrl || o.campaign.landingMediaUrl || o.campaign.logoUrl,
        venue: o.campaign.venue,
        startDate: o.campaign.startDate,
        endDate: o.campaign.endDate,
      },
    })),
  });
}
