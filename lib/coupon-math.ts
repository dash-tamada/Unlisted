/**
 * Client-safe half of the coupon model — pure functions and constants only,
 * zero imports of prisma or anything else that touches a DB connection.
 *
 * Split out of lib/coupons.ts for the same reason lib/permissions-constants.ts
 * was split out of lib/permissions.ts: the storefront checkout is a Client
 * Component and needs the discount maths and the rejection copy, and Next.js
 * poisons an entire client bundle the moment any server-only import appears
 * anywhere in its module graph — even if the client code never calls it.
 *
 * lib/coupons.ts re-exports everything here, so server-side imports of
 * "@/lib/coupons" keep working unchanged.
 */

export type CouponRejectReason =
  | "NOT_FOUND"
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "LIMIT_REACHED"
  | "CUSTOMER_LIMIT_REACHED"
  | "MIN_ORDER_NOT_MET"
  | "NOT_APPLICABLE";

/** Customer-facing copy. Deliberately vague about WHY a coupon is unknown vs
 *  inactive — both say "not valid" — so this endpoint can't be used to
 *  enumerate which codes exist. The reasons that ARE disclosed (expired,
 *  limit reached, minimum not met) are ones the customer needs in order to
 *  act, and reveal nothing they couldn't learn by simply trying the code. */
export const COUPON_REJECT_MESSAGES: Record<CouponRejectReason, string> = {
  NOT_FOUND: "That coupon code isn't valid for this event.",
  INACTIVE: "That coupon code isn't valid for this event.",
  NOT_STARTED: "This coupon isn't active yet.",
  EXPIRED: "This coupon has expired.",
  LIMIT_REACHED: "This coupon has been fully redeemed.",
  CUSTOMER_LIMIT_REACHED: "You've already used this coupon the maximum number of times.",
  MIN_ORDER_NOT_MET: "Your order doesn't meet this coupon's minimum value.",
  NOT_APPLICABLE: "This coupon doesn't apply to the tickets you've selected.",
};

export const COUPON_DISCOUNT_TYPES = ["PERCENTAGE", "FLAT"] as const;
export type CouponDiscountType = (typeof COUPON_DISCOUNT_TYPES)[number];

export const REDEMPTION_STATUSES = ["RESERVED", "REDEEMED", "RELEASED"] as const;
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];

export const REDEMPTION_STATUS_LABELS: Record<RedemptionStatus, string> = {
  RESERVED: "Pending payment",
  REDEEMED: "Redeemed",
  RELEASED: "Released",
};

/** Normalizes a mobile number down to the last 10 digits, so the
 *  per-customer limit treats "+91 98765 43210", "09876543210" and
 *  "9876543210" as one person. Without this the limit is trivially defeated
 *  by retyping the same number in a different format. */
export function normalizeMobileKey(mobile: string): string {
  const digits = String(mobile || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** Coupon codes are compared case- and whitespace-insensitively; the
 *  normalized form is what's stored, so the DB unique index enforces
 *  "SUMMER20" and "summer 20" as the same coupon rather than allowing two. */
export function normalizeCouponCode(code: string): string {
  return String(code || "").replace(/\s+/g, "").toUpperCase();
}

export type CouponLike = {
  discountType: string;
  percentBp: number | null;
  flatPaise: number | null;
  maxDiscountPaise: number | null;
};

/** The discount a coupon grants against a given order value, in paise.
 *
 *  Always capped at the order value itself — a ₹500-off coupon on a ₹300
 *  order discounts ₹300, never ₹500, and can never drive the payable amount
 *  negative or produce a refund the platform didn't intend. */
export function computeDiscountPaise(coupon: CouponLike, grossListedPaise: number): number {
  const gross = Math.max(0, Math.round(grossListedPaise));
  if (gross === 0) return 0;

  let discount: number;
  if (coupon.discountType === "PERCENTAGE") {
    const bp = Math.max(0, coupon.percentBp ?? 0);
    discount = Math.round((gross * bp) / 10_000);
    if (coupon.maxDiscountPaise != null && coupon.maxDiscountPaise >= 0) {
      discount = Math.min(discount, coupon.maxDiscountPaise);
    }
  } else {
    discount = Math.max(0, coupon.flatPaise ?? 0);
  }

  return Math.min(discount, gross);
}

/** Human summary of a coupon's value, e.g. "20% off (up to ₹500)" or
 *  "₹250 off" — used on the admin list and echoed to the customer when a
 *  code is applied, so both sides describe the same coupon identically. */
export function describeCouponValue(coupon: CouponLike): string {
  if (coupon.discountType === "PERCENTAGE") {
    const pct = (coupon.percentBp ?? 0) / 100;
    const base = `${Number.isInteger(pct) ? pct : pct.toFixed(2)}% off`;
    if (coupon.maxDiscountPaise != null) return `${base} (up to ₹${Math.round(coupon.maxDiscountPaise / 100)})`;
    return base;
  }
  return `₹${Math.round((coupon.flatPaise ?? 0) / 100)} off`;
}
