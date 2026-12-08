import { prisma } from "./prisma";
import { computePricing, type GstRateConfig, type PricingBreakdown } from "./gst";
import {
  COUPON_REJECT_MESSAGES,
  computeDiscountPaise,
  normalizeCouponCode,
  normalizeMobileKey,
  type CouponRejectReason,
} from "./coupon-math";

// Re-exported so server-side callers can keep importing everything coupon
// related from "@/lib/coupons" — see lib/coupon-math.ts for why the pure
// half lives in its own file.
export * from "./coupon-math";

/**
 * Discount coupon evaluation, claiming and redemption history.
 *
 * The claim lifecycle deliberately mirrors TicketInventoryReservation, which
 * is the pattern this codebase already uses everywhere something is spoken
 * for before it's paid for:
 *
 *   RESERVED   the moment an Order claims the coupon (NOT at payment success)
 *   REDEEMED   payment settled
 *   RELEASED   the order failed, expired, or was cancelled — capacity returns
 *
 * Counting a claim against the limit at reservation time rather than at
 * payment time is what makes an atomic conditional update able to stop a
 * "first 100 only" coupon from being over-redeemed by concurrent checkouts.
 * Waiting until payment would mean 500 people could all be mid-checkout
 * against the last remaining use, and 500 of them would win.
 *
 * The flip side is handled too: a claim that never converts is released and
 * decremented back out (see releaseCouponClaim, called from the same places
 * that release ticket inventory), so abandoned checkouts don't permanently
 * burn coupon capacity.
 */

export type EvaluatedCoupon = {
  id: string;
  code: string;
  description: string | null;
  discountType: string;
  discountPaise: number;
};

export type CouponEvaluation =
  | { ok: true; coupon: EvaluatedCoupon }
  | { ok: false; reason: CouponRejectReason; message: string };

/**
 * Checks every limit on a coupon against a specific pending purchase and
 * returns either the discount it grants or the reason it doesn't apply.
 *
 * READ-ONLY — this reserves nothing. It backs both the customer-facing
 * "Apply" button (where it may be called repeatedly as the cart changes) and
 * the checkout route's re-validation. The checkout route MUST call it again
 * rather than trusting a discount computed by the browser, and then claim
 * atomically via claimCoupon(): the gap between "we checked the limit" and
 * "we consumed a use" is exactly where a race lives, and only the atomic
 * claim closes it.
 */
export async function evaluateCoupon(params: {
  campaignId: string;
  code: string;
  grossListedPaise: number;
  ticketTypeId: string;
  ticketPhaseId: string;
  buyerMobile?: string | null;
}): Promise<CouponEvaluation> {
  const code = normalizeCouponCode(params.code);
  if (!code) return reject("NOT_FOUND");

  const coupon = await prisma.coupon.findUnique({
    where: { campaignId_code: { campaignId: params.campaignId, code } },
    include: { ticketTypes: { select: { ticketTypeId: true } }, phases: { select: { ticketPhaseId: true } } },
  });

  if (!coupon) return reject("NOT_FOUND");
  if (!coupon.active) return reject("INACTIVE");

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) return reject("NOT_STARTED");
  if (coupon.endsAt && coupon.endsAt < now) return reject("EXPIRED");

  // Restriction lists WIDEN each other: an empty pair of lists means "applies
  // to everything in this campaign", and once either list has entries the
  // order qualifies by matching either one. This reads the way the admin UI
  // presents it — a single "Applies to" checklist of ticket types and phases
  // — rather than requiring an order to satisfy two independent filters at
  // once, which would make selecting one type and one phase silently match
  // nothing at all.
  const hasRestrictions = coupon.ticketTypes.length > 0 || coupon.phases.length > 0;
  if (hasRestrictions) {
    const typeMatch = coupon.ticketTypes.some((t) => t.ticketTypeId === params.ticketTypeId);
    const phaseMatch = coupon.phases.some((p) => p.ticketPhaseId === params.ticketPhaseId);
    if (!typeMatch && !phaseMatch) return reject("NOT_APPLICABLE");
  }

  if (coupon.minOrderPaise > 0 && params.grossListedPaise < coupon.minOrderPaise) {
    return reject("MIN_ORDER_NOT_MET");
  }

  if (coupon.totalRedemptionLimit != null && coupon.redeemedCount >= coupon.totalRedemptionLimit) {
    return reject("LIMIT_REACHED");
  }

  if (coupon.perCustomerLimit != null) {
    const mobileKey = normalizeMobileKey(params.buyerMobile ?? "");
    // No identifiable buyer yet (the customer is previewing the code before
    // entering their details) — the limit can't be evaluated, so it's
    // enforced at claim time instead, where the mobile number is always
    // known. Showing the discount optimistically here and rejecting at
    // checkout is the right order: the alternative refuses to preview any
    // per-customer coupon at all.
    if (mobileKey) {
      const used = await countCustomerRedemptions(coupon.id, mobileKey);
      if (used >= coupon.perCustomerLimit) return reject("CUSTOMER_LIMIT_REACHED");
    }
  }

  const discountPaise = computeDiscountPaise(coupon, params.grossListedPaise);
  return {
    ok: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountPaise,
    },
  };
}

function reject(reason: CouponRejectReason): CouponEvaluation {
  return { ok: false, reason, message: COUPON_REJECT_MESSAGES[reason] };
}

/** Uses of a coupon by one buyer that still count: RESERVED (mid-checkout)
 *  and REDEEMED (paid). RELEASED rows are history, not consumption. */
async function countCustomerRedemptions(couponId: string, mobileKey: string): Promise<number> {
  return prisma.couponRedemption.count({
    where: { couponId, buyerMobile: mobileKey, status: { in: ["RESERVED", "REDEEMED"] } },
  });
}

export type ClaimResult =
  | { ok: true; redemptionId: string }
  | { ok: false; reason: CouponRejectReason; message: string };

/**
 * Atomically consumes one use of a coupon and writes its redemption-history
 * row. This is the ONLY place Coupon.redeemedCount is ever incremented.
 *
 * The guard is the same conditional-updateMany pattern holdInventory() uses
 * for ticket allocation: the `redeemedCount: { lt: limit }` condition is
 * re-evaluated by Postgres against the live row at UPDATE time, not against
 * the value read a moment earlier, so a concurrent claim that landed in
 * between is still caught and the second caller is correctly rejected.
 */
export async function claimCoupon(params: {
  couponId: string;
  orderId: string;
  campaignId: string;
  buyerName: string;
  buyerMobile: string;
  buyerEmail?: string | null;
  customerId?: string | null;
  discountPaise: number;
  orderGrossPaise: number;
  orderTotalPaise: number;
}): Promise<ClaimResult> {
  const coupon = await prisma.coupon.findUnique({ where: { id: params.couponId } });
  if (!coupon) return reject("NOT_FOUND") as ClaimResult;
  if (!coupon.active) return reject("INACTIVE") as ClaimResult;

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) return reject("NOT_STARTED") as ClaimResult;
  if (coupon.endsAt && coupon.endsAt < now) return reject("EXPIRED") as ClaimResult;

  const mobileKey = normalizeMobileKey(params.buyerMobile);

  // Per-customer limit is checked here and not inside the atomic update
  // because it counts rows in a different table. Two simultaneous checkouts
  // by the SAME person could in principle both pass this check — an
  // acceptable and self-limiting edge (one human, two browser tabs, and the
  // total-redemption cap still holds absolutely), whereas the cross-customer
  // race that the atomic guard below prevents is the one that actually
  // matters commercially.
  if (coupon.perCustomerLimit != null && mobileKey) {
    const used = await countCustomerRedemptions(coupon.id, mobileKey);
    if (used >= coupon.perCustomerLimit) return reject("CUSTOMER_LIMIT_REACHED") as ClaimResult;
  }

  const claimed = await prisma.coupon.updateMany({
    where: {
      id: coupon.id,
      active: true,
      ...(coupon.totalRedemptionLimit != null ? { redeemedCount: { lt: coupon.totalRedemptionLimit } } : {}),
    },
    data: { redeemedCount: { increment: 1 } },
  });
  if (claimed.count === 0) return reject("LIMIT_REACHED") as ClaimResult;

  try {
    const redemption = await prisma.couponRedemption.create({
      data: {
        couponId: coupon.id,
        campaignId: params.campaignId,
        orderId: params.orderId,
        couponCode: coupon.code,
        customerId: params.customerId ?? null,
        buyerName: params.buyerName,
        buyerMobile: mobileKey,
        buyerEmail: params.buyerEmail ?? null,
        discountPaise: params.discountPaise,
        orderGrossPaise: params.orderGrossPaise,
        orderTotalPaise: params.orderTotalPaise,
        status: "RESERVED",
      },
    });
    return { ok: true, redemptionId: redemption.id };
  } catch (err) {
    // The unique index on orderId rejected a second claim for the same order
    // (a double-submitted checkout). Hand back the use we just incremented —
    // failing to do so would silently leak coupon capacity on every retry.
    await prisma.coupon.updateMany({ where: { id: coupon.id, redeemedCount: { gte: 1 } }, data: { redeemedCount: { decrement: 1 } } });
    throw err;
  }
}

/** RESERVED -> REDEEMED on payment success. Does not touch redeemedCount:
 *  the use was already counted when it was reserved. Idempotent, because
 *  finalizePaidOrder() can be reached by both the verify route and the
 *  webhook for the same order. */
export async function markCouponRedeemed(orderId: string): Promise<void> {
  await prisma.couponRedemption.updateMany({
    where: { orderId, status: "RESERVED" },
    data: { status: "REDEEMED", redeemedAt: new Date() },
  });
}

/** RESERVED -> RELEASED, returning the use to the pool. Called wherever
 *  ticket inventory is released: hold expiry, payment failure, explicit
 *  cancellation.
 *
 *  Only ever releases a RESERVED row. A REDEEMED one is deliberately left
 *  alone even when its order is later refunded — same reasoning as
 *  markOrderRefunded() not returning ticket inventory to the pool. Silently
 *  restoring a limited coupon's capacity on refund would let a buy-then-
 *  refund cycle defeat a per-customer limit outright; an admin who wants to
 *  give that use back can raise the limit deliberately, and the history
 *  report shows the refunded order alongside its redemption either way. */
export async function releaseCouponClaim(orderId: string, reason: string): Promise<void> {
  const released = await prisma.couponRedemption.updateMany({
    where: { orderId, status: "RESERVED" },
    data: { status: "RELEASED", releasedAt: new Date(), releaseReason: reason },
  });
  if (released.count === 0) return;

  const redemption = await prisma.couponRedemption.findUnique({ where: { orderId }, select: { couponId: true } });
  if (!redemption) return;
  await prisma.coupon.updateMany({
    where: { id: redemption.couponId, redeemedCount: { gte: 1 } },
    data: { redeemedCount: { decrement: 1 } },
  });
}

/**
 * Full priced quote for a pending purchase: applies the coupon (if any and
 * if valid) to the listed amount, then runs the GST breakdown on the
 * discounted value.
 *
 * Shared by the coupon-preview endpoint and the checkout route so the price
 * the customer is shown and the price they're charged come from one call
 * site. An invalid coupon degrades to an un-discounted quote plus a reason,
 * rather than an error, so the UI can render the price AND the explanation
 * together.
 */
export async function quoteWithCoupon(params: {
  campaignId: string;
  grossListedPaise: number;
  gst: GstRateConfig;
  ticketTypeId: string;
  ticketPhaseId: string;
  couponCode?: string | null;
  buyerMobile?: string | null;
}): Promise<{ breakdown: PricingBreakdown; coupon: EvaluatedCoupon | null; couponError: { reason: CouponRejectReason; message: string } | null }> {
  if (!params.couponCode) {
    return { breakdown: computePricing({ ...params.gst, grossListedPaise: params.grossListedPaise }), coupon: null, couponError: null };
  }

  const evaluation = await evaluateCoupon({
    campaignId: params.campaignId,
    code: params.couponCode,
    grossListedPaise: params.grossListedPaise,
    ticketTypeId: params.ticketTypeId,
    ticketPhaseId: params.ticketPhaseId,
    buyerMobile: params.buyerMobile,
  });

  if (!evaluation.ok) {
    return {
      breakdown: computePricing({ ...params.gst, grossListedPaise: params.grossListedPaise }),
      coupon: null,
      couponError: { reason: evaluation.reason, message: evaluation.message },
    };
  }

  return {
    breakdown: computePricing({
      ...params.gst,
      grossListedPaise: params.grossListedPaise,
      discountPaise: evaluation.coupon.discountPaise,
    }),
    coupon: evaluation.coupon,
    couponError: null,
  };
}
