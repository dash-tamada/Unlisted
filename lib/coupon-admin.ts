import { prisma } from "./prisma";
import { normalizeCouponCode } from "./coupon-math";
import { rupeesToPaise } from "./gst";

/**
 * Admin-side coupon input parsing and validation, shared by the create
 * (POST /coupons) and update (PATCH /coupons/[couponId]) routes.
 *
 * Lives in lib/ rather than being exported from a route file because
 * Next.js App Router route modules may only export HTTP method handlers and
 * a small set of config values — any other named export is a build-time
 * type error, not just a style issue.
 *
 * Everything here converts human units at the boundary: admins type rupees
 * and percentages, the database stores paise and basis points, and no
 * fractional value ever survives past this file.
 */

/** The Coupon columns this parser is allowed to write. Spelled out rather
 *  than left as Record<string, unknown> so that a typo in a field name is a
 *  compile error here, and so the POST route can prove to the type-checker
 *  that `code` and `discountType` were actually produced before it creates a
 *  row — which a loose record can't express. */
export type CouponWritableFields = {
  code?: string;
  description?: string | null;
  discountType?: string;
  percentBp?: number | null;
  flatPaise?: number | null;
  maxDiscountPaise?: number | null;
  minOrderPaise?: number;
  totalRedemptionLimit?: number | null;
  perCustomerLimit?: number | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  active?: boolean;
};

export type ParsedCoupon =
  | { ok: true; data: CouponWritableFields; ticketTypeIds?: string[]; ticketPhaseIds?: string[] }
  | { ok: false; error: string };

export function parseCouponBody(body: Record<string, unknown>, { partial }: { partial: boolean }): ParsedCoupon {
  const data: CouponWritableFields = {};

  if (body.code !== undefined || !partial) {
    const code = normalizeCouponCode(String(body.code ?? ""));
    if (code.length < 3) return { ok: false, error: "Coupon code must be at least 3 characters." };
    if (code.length > 24) return { ok: false, error: "Coupon code must be 24 characters or fewer." };
    if (!/^[A-Z0-9_-]+$/.test(code)) {
      return { ok: false, error: "Coupon code can only contain letters, numbers, hyphens and underscores." };
    }
    data.code = code;
  }

  if (body.description !== undefined) {
    const d = typeof body.description === "string" ? body.description.trim() : "";
    data.description = d || null;
  }

  const discountType = body.discountType !== undefined ? String(body.discountType) : partial ? undefined : "";
  if (discountType !== undefined) {
    if (discountType !== "PERCENTAGE" && discountType !== "FLAT") {
      return { ok: false, error: "Choose whether the discount is a percentage or a flat amount." };
    }
    data.discountType = discountType;

    if (discountType === "PERCENTAGE") {
      const percent = Number(body.percent);
      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
        return { ok: false, error: "Enter a discount percentage between 1 and 100." };
      }
      data.percentBp = Math.round(percent * 100);
      // The two value columns are kept mutually exclusive: switching a
      // coupon's type clears the other one, so a coupon can never carry a
      // stale ₹ amount that a later reader mistakes for its discount.
      data.flatPaise = null;
      const maxDiscount = Number(body.maxDiscountRupees);
      data.maxDiscountPaise = Number.isFinite(maxDiscount) && maxDiscount > 0 ? rupeesToPaise(maxDiscount) : null;
    } else {
      const flat = Number(body.flatRupees);
      if (!Number.isFinite(flat) || flat <= 0) return { ok: false, error: "Enter a discount amount greater than zero." };
      data.flatPaise = rupeesToPaise(flat);
      data.percentBp = null;
      // A flat discount is already an absolute cap — a second cap on top
      // would be meaningless, so it's cleared rather than left dangling.
      data.maxDiscountPaise = null;
    }
  }

  if (body.minOrderRupees !== undefined) {
    if (body.minOrderRupees === "" || body.minOrderRupees === null) {
      data.minOrderPaise = 0;
    } else {
      const min = Number(body.minOrderRupees);
      if (!Number.isFinite(min) || min < 0) return { ok: false, error: "Minimum order value must be zero or more." };
      data.minOrderPaise = rupeesToPaise(min);
    }
  }

  // Limits: an empty string or null explicitly means "no limit", which is
  // deliberately distinct from 0 — a limit of zero would make the coupon
  // permanently unusable, so it's rejected as a typo rather than accepted.
  const limitFields = [
    ["totalRedemptionLimit", "Total redemption limit"],
    ["perCustomerLimit", "Per-customer limit"],
  ] as const;
  for (const [key, label] of limitFields) {
    if (body[key] !== undefined) {
      const raw = body[key];
      if (raw === null || raw === "") {
        data[key] = null;
      } else {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1) {
          return { ok: false, error: `${label} must be a whole number of 1 or more, or left blank for unlimited.` };
        }
        data[key] = n;
      }
    }
  }

  for (const key of ["startsAt", "endsAt"] as const) {
    if (body[key] !== undefined) {
      const raw = body[key];
      if (raw === null || raw === "") {
        data[key] = null;
      } else {
        const date = new Date(String(raw));
        if (Number.isNaN(date.getTime())) {
          return { ok: false, error: `Enter a valid ${key === "startsAt" ? "start" : "end"} date.` };
        }
        data[key] = date;
      }
    }
  }

  const { startsAt, endsAt } = data;
  if (startsAt && endsAt && startsAt >= endsAt) {
    return { ok: false, error: "The coupon's end date must be after its start date." };
  }

  if (typeof body.active === "boolean") data.active = body.active;

  const ticketTypeIds = Array.isArray(body.ticketTypeIds) ? body.ticketTypeIds.map(String) : undefined;
  const ticketPhaseIds = Array.isArray(body.ticketPhaseIds) ? body.ticketPhaseIds.map(String) : undefined;

  return { ok: true, data, ticketTypeIds, ticketPhaseIds };
}

/** Filters requested restriction targets down to ones that actually belong to
 *  this campaign. Without this, a crafted request could attach a coupon to
 *  another event's ticket types and quietly widen where it applies. */
export async function validTicketTypeIds(campaignId: string, ids: string[] | undefined): Promise<string[]> {
  if (!ids || ids.length === 0) return [];
  const rows = await prisma.ticketType.findMany({ where: { campaignId, id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function validTicketPhaseIds(campaignId: string, ids: string[] | undefined): Promise<string[]> {
  if (!ids || ids.length === 0) return [];
  const rows = await prisma.ticketPhase.findMany({ where: { id: { in: ids }, ticketType: { campaignId } }, select: { id: true } });
  return rows.map((r) => r.id);
}
