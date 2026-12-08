import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { createRazorpayOrder } from "@/lib/razorpay";
import { finalizePaidOrder } from "@/lib/tickets";
import { getCustomerSessionFromCookieStore } from "@/lib/customer-auth";
import { recordAnalyticsEventSafe } from "@/lib/analytics";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";
import { assertBreakdownBalances, computePricing, resolvePlaceOfSupply, resolveTicketTypeGst, rupeesToPaise } from "@/lib/gst";
import { getGstSettings } from "@/lib/gst-settings";
import { claimCoupon, evaluateCoupon } from "@/lib/coupons";
import { campaignBlockedReason } from "@/lib/campaign-availability";
import { rateLimitByIp } from "@/lib/rate-limit";
import { normalizeImportedMobile } from "@/lib/validators";

/** Turns a HELD inventory reservation (see Phase 2's
 *  /api/public/campaigns/[code]/reservations) into a native Order and a
 *  matching Razorpay Order the client can open Checkout against. Does not
 *  touch inventory itself — the reservation already claimed it; this just
 *  attaches billing/payment context to that claim. */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "checkout", 20, 60);
  if (limited) return limited;

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { code: params.code.toUpperCase() },
      include: { organization: { select: { status: true } } },
    });
    if (!campaign || campaign.status !== "LIVE") {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }
    // Independent re-check (spec section 14) — the single most important
    // enforcement point: this is where money actually moves, so it must
    // never trust that a reservation being HELD already implies the event
    // is still legitimately sellable (an approval could have been revoked,
    // or sales explicitly paused, after the reservation was created).
    if (campaignBlockedReason(campaign)) {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const reservationId = typeof body.reservationId === "string" ? body.reservationId : null;
    const buyerName = typeof body.buyerName === "string" ? body.buyerName.trim() : "";
    // R2-12: normalized to E.164 here so every later exact-string comparison
    // against Customer.mobile (My Bookings, self-cancel ownership) compares
    // like with like — buyerMobile used to be stored exactly as typed, which
    // only happened to line up because the storefront always sent an
    // already-+91-prefixed value; a non-storefront caller or a future client
    // change would silently break both of those lookups.
    const rawBuyerMobile = typeof body.buyerMobile === "string" ? body.buyerMobile.trim() : "";
    const buyerMobileCheck = normalizeImportedMobile(rawBuyerMobile);
    const buyerMobile = buyerMobileCheck.valid ? buyerMobileCheck.value : rawBuyerMobile;
    const buyerEmail = typeof body.buyerEmail === "string" ? body.buyerEmail.trim() || null : null;
    const eventRegistrationId = typeof body.eventRegistrationId === "string" ? body.eventRegistrationId : null;
    // Only the coupon CODE is accepted from the client — never a discount
    // amount. The discount is always recomputed server-side below, so a
    // tampered request can at most name a coupon that the server then
    // independently decides is worth nothing.
    const couponCode = typeof body.couponCode === "string" ? body.couponCode.trim() : "";

    if (!reservationId) return NextResponse.json({ error: "reservationId is required." }, { status: 400 });
    if (buyerName.length < 2) return NextResponse.json({ error: "Enter the buyer's name." }, { status: 400 });
    if (buyerMobile.length < 10) return NextResponse.json({ error: "Enter a valid mobile number." }, { status: 400 });

    const reservation = await prisma.ticketInventoryReservation.findUnique({
      where: { id: reservationId },
      include: {
        ticketPhase: { include: { ticketType: true } },
        groupTicketPackage: true,
      },
    });
    if (!reservation || reservation.ticketPhase.ticketType.campaignId !== campaign.id) {
      return NextResponse.json({ error: "Reservation not found for this event." }, { status: 404 });
    }
    if (reservation.status !== "HELD") {
      return NextResponse.json({ error: "This ticket hold is no longer active — please select tickets again." }, { status: 409 });
    }
    if (reservation.expiresAt <= new Date()) {
      return NextResponse.json({ error: "This ticket hold has expired — please select tickets again." }, { status: 409 });
    }

    // GO-12: eventRegistrationId comes straight from the client and is written
    // onto the order — it drives the admin registration panel's "did this
    // person pay" logic and its Cancel & Refund affordance. Every other
    // client value in this handler is validated; this one must be too, or a
    // caller can attribute their payment to someone else's registration.
    // Require that it exists and belongs to THIS campaign.
    if (eventRegistrationId) {
      const registration = await prisma.eventRegistration.findUnique({
        where: { id: eventRegistrationId },
        select: { campaignId: true },
      });
      if (!registration || registration.campaignId !== campaign.id) {
        return NextResponse.json({ error: "Registration not found for this event." }, { status: 404 });
      }
    }
    if (reservation.orderId) {
      // Already has an order (e.g. the customer clicked "Pay" twice) —
      // hand back the existing one instead of creating a duplicate.
      const existing = await prisma.order.findUnique({ where: { id: reservation.orderId } });
      if (existing && existing.status !== "FAILED" && existing.status !== "EXPIRED") {
        // A free order (fully-discounted coupon, or a ₹0 ticket type) never
        // gets a Razorpay order — hand back its tickets directly instead of
        // Razorpay fields it will never have. finalizePaidOrder is
        // idempotent, so calling it again here if it's somehow still
        // PENDING (or re-calling it when it's already PAID) is always safe
        // and never re-sends the confirmation SMS.
        if (existing.totalPaise <= 0) {
          const result = await finalizePaidOrder(existing.id, {});
          const tickets = await prisma.ticket.findMany({ where: { orderId: existing.id }, select: { id: true, uniqueCode: true } });
          return NextResponse.json({
            free: true,
            orderId: existing.id,
            tickets,
            buyerName: existing.buyerName,
            buyerMobile: existing.buyerMobile,
            buyerEmail: existing.buyerEmail,
            pricing: pricingResponse(existing),
            alreadyProcessed: result.alreadyProcessed,
          });
        }
        return NextResponse.json({
          orderId: existing.id,
          razorpayOrderId: existing.razorpayOrderId,
          // Read back from the paise column, not `totalAmount * 100` — the
          // rupee column is rounded, and once GST is in play that rounding
          // would ask Razorpay to charge a different amount than the tax
          // invoice says was charged.
          amountPaise: existing.totalPaise,
          currency: "INR",
          keyId: process.env.RAZORPAY_KEY_ID,
          buyerName: existing.buyerName,
          buyerMobile: existing.buyerMobile,
          buyerEmail: existing.buyerEmail,
          pricing: pricingResponse(existing),
        });
      }
    }

    const quantity = reservation.quantity;
    const unitPrice = reservation.ticketPhase.price;
    // The listed amount, in paise: a group package's bundle price if one was
    // chosen, otherwise unit price x quantity. Computed ONCE for the whole
    // order rather than per ticket and summed — per-ticket rounding would
    // make 10 tickets cost a paisa more or less than 10x one ticket.
    const listedRupees = reservation.groupTicketPackage ? reservation.groupTicketPackage.finalPrice : unitPrice * quantity;
    const grossListedPaise = rupeesToPaise(listedRupees);

    // Tax identity and rates come from the platform settings; only the place
    // of supply can be overridden by this event (an out-of-state venue).
    const gstSettings = await getGstSettings();
    const gst = resolveTicketTypeGst(reservation.ticketPhase.ticketType, campaign, gstSettings);
    const placeOfSupply = resolvePlaceOfSupply(campaign);

    // Re-evaluate the coupon server-side. The browser already previewed a
    // discount via /coupons/validate, but that preview is advisory only:
    // limits may have been exhausted by someone else in the seconds since,
    // and the response body can't be trusted regardless.
    let couponId: string | null = null;
    let couponCodeApplied: string | null = null;
    let discountPaise = 0;
    if (couponCode) {
      const evaluation = await evaluateCoupon({
        campaignId: campaign.id,
        code: couponCode,
        grossListedPaise,
        ticketTypeId: reservation.ticketPhase.ticketTypeId,
        ticketPhaseId: reservation.ticketPhaseId,
        buyerMobile,
      });
      if (!evaluation.ok) {
        // Hard-fail rather than silently charging full price: the customer
        // is looking at a discounted total and clicking Pay, so quietly
        // taking more money than the screen showed would be indefensible.
        return NextResponse.json({ error: evaluation.message, couponRejected: true, reason: evaluation.reason }, { status: 409 });
      }
      couponId = evaluation.coupon.id;
      couponCodeApplied = evaluation.coupon.code;
      discountPaise = evaluation.coupon.discountPaise;
    }

    const breakdown = computePricing({ ...gst, grossListedPaise, discountPaise });
    // Belt-and-braces: refuse to persist a breakdown whose parts don't add
    // up. A failed checkout the customer can retry beats a wrong figure on
    // a tax invoice that has to be credit-noted later.
    assertBreakdownBalances(breakdown);

    let customerId: string | null = null;
    try {
      const customer = await getCustomerSessionFromCookieStore(cookies());
      customerId = customer?.id ?? null;
    } catch {
      customerId = null;
    }

    const order = await prisma.order.create({
      data: {
        campaignId: campaign.id,
        ticketPhaseId: reservation.ticketPhaseId,
        groupTicketPackageId: reservation.groupTicketPackageId,
        eventRegistrationId,
        customerId,
        buyerName,
        buyerMobile,
        buyerEmail,
        quantity,
        unitPrice,

        // Money of record, in paise.
        grossListedPaise: breakdown.grossListedPaise,
        discountPaise: breakdown.discountPaise,
        taxableValuePaise: breakdown.taxableValuePaise,
        cgstRateBp: breakdown.cgstRateBp,
        sgstRateBp: breakdown.sgstRateBp,
        cgstAmountPaise: breakdown.cgstAmountPaise,
        sgstAmountPaise: breakdown.sgstAmountPaise,
        totalPaise: breakdown.totalPaise,
        gstApplied: breakdown.gstApplied,
        priceIncludedGst: breakdown.priceIncludedGst,
        hsnSacCode: gst.hsnSacCode,
        placeOfSupplyCode: placeOfSupply.code,
        placeOfSupplyName: placeOfSupply.name,
        sellerGstin: gstSettings?.gstin ?? null,

        couponId,
        couponCode: couponCodeApplied,

        // Legacy whole-rupee mirrors, kept in sync so the revenue dashboards
        // and tracking-link stats that sum them keep working unchanged.
        subtotal: Math.round(breakdown.taxableValuePaise / 100),
        taxAmount: Math.round(breakdown.totalTaxPaise / 100),
        totalAmount: Math.round(breakdown.totalPaise / 100),

        status: "PENDING",
      },
    });

    const linked = await prisma.ticketInventoryReservation.updateMany({
      where: { id: reservation.id, status: "HELD", orderId: null },
      data: { orderId: order.id },
    });
    if (linked.count === 0) {
      // Someone else linked this same reservation in the moment between
      // our checks and here (e.g. a duplicate submit) — don't leave an
      // orphaned Order behind.
      await prisma.order.delete({ where: { id: order.id } });
      return NextResponse.json({ error: "This ticket hold was just used by another request — please try again." }, { status: 409 });
    }

    // Claim the coupon only AFTER the reservation is successfully linked, so
    // the losing side of a duplicate-submit race (whose Order was just
    // deleted above) never consumes a redemption. This is the atomic step —
    // evaluateCoupon() above only checked, it reserved nothing, and a
    // limited coupon can be exhausted by someone else in between.
    if (couponId) {
      const claim = await claimCoupon({
        couponId,
        orderId: order.id,
        campaignId: campaign.id,
        buyerName,
        buyerMobile,
        buyerEmail,
        customerId,
        discountPaise: breakdown.discountPaise,
        orderGrossPaise: breakdown.grossListedPaise,
        orderTotalPaise: breakdown.totalPaise,
      });
      if (!claim.ok) {
        // The coupon ran out between evaluation and claim. Unwind cleanly:
        // detach and delete the order, leaving the ticket hold itself intact
        // so the customer can simply retry without the coupon.
        await prisma.ticketInventoryReservation.updateMany({ where: { id: reservation.id, orderId: order.id }, data: { orderId: null } });
        await prisma.order.delete({ where: { id: order.id } });
        return NextResponse.json({ error: claim.message, couponRejected: true, reason: claim.reason }, { status: 409 });
      }
    }

    // Nothing to charge — a ₹0 ticket type, or a coupon that discounted the
    // order all the way to zero. Razorpay's Orders API rejects a 0-amount
    // order outright (this is exactly what was surfacing to customers as
    // "Could not start checkout"), and there's no reason to send them to a
    // payment gateway to pay nothing anyway. Confirm the booking immediately
    // instead: finalizePaidOrder issues the tickets, sends the confirmation
    // SMS, and records the same PAYMENT_SUCCESS/TICKET_ISSUED analytics a
    // real payment would — the only thing skipped is Razorpay itself.
    if (breakdown.totalPaise <= 0) {
      const result = await finalizePaidOrder(order.id, {});
      const tickets = await prisma.ticket.findMany({ where: { orderId: order.id }, select: { id: true, uniqueCode: true } });
      return NextResponse.json({
        free: true,
        orderId: order.id,
        tickets,
        buyerName,
        buyerMobile,
        buyerEmail,
        pricing: pricingResponse(order),
        alreadyProcessed: result.alreadyProcessed,
      });
    }

    const razorpayOrder = await createRazorpayOrder({
      amountPaise: breakdown.totalPaise,
      receipt: order.id,
      notes: { campaignCode: campaign.code, ticketPhaseId: reservation.ticketPhaseId, orderId: order.id },
    });

    await prisma.order.update({ where: { id: order.id }, data: { razorpayOrderId: razorpayOrder.id, status: "PAYMENT_INITIATED" } });

    await recordAnalyticsEventSafe({
      campaignId: campaign.id,
      eventType: ANALYTICS_EVENT_TYPES.PAYMENT_INITIATED,
      sessionId: reservation.sessionId,
      orderId: order.id,
      ticketPhaseId: reservation.ticketPhaseId,
      metadata: {
        totalAmount: Math.round(breakdown.totalPaise / 100),
        totalPaise: breakdown.totalPaise,
        discountPaise: breakdown.discountPaise,
        couponCode: couponCodeApplied,
      },
    });

    return NextResponse.json({
      orderId: order.id,
      razorpayOrderId: razorpayOrder.id,
      amountPaise: razorpayOrder.amountPaise,
      currency: razorpayOrder.currency,
      keyId: razorpayOrder.keyId,
      buyerName,
      buyerMobile,
      buyerEmail,
      pricing: pricingResponse(order),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not start checkout.", { exposeDetail: false });
  }
}

/** The tax/discount breakdown shape the storefront renders. Derived from the
 *  persisted Order rather than recomputed, so what the customer sees on the
 *  confirmation screen is literally what was written to the database and
 *  what will appear on their tax invoice. */
function pricingResponse(order: {
  grossListedPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  cgstRateBp: number;
  sgstRateBp: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  totalPaise: number;
  gstApplied: boolean;
  priceIncludedGst: boolean;
  couponCode: string | null;
}) {
  return {
    grossListedPaise: order.grossListedPaise,
    discountPaise: order.discountPaise,
    taxableValuePaise: order.taxableValuePaise,
    cgstRateBp: order.cgstRateBp,
    sgstRateBp: order.sgstRateBp,
    cgstAmountPaise: order.cgstAmountPaise,
    sgstAmountPaise: order.sgstAmountPaise,
    totalPaise: order.totalPaise,
    gstApplied: order.gstApplied,
    priceIncludedGst: order.priceIncludedGst,
    couponCode: order.couponCode,
  };
}
