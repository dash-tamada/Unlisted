import { prisma } from "./prisma";
import type { GstSettings } from "./gst";

/**
 * Server-side accessor for the platform's GST configuration.
 *
 * Split from lib/gst.ts (which is pure and imported by Client Components)
 * because this touches the database — same reason lib/coupon-math.ts is
 * split from lib/coupons.ts.
 *
 * The settings row is the same "singleton" SiteSettings record the social
 * links and footer page content already live on, so GST config is not a new
 * storage concept — just more columns on the row Admin -> Settings already
 * edits.
 */

const SINGLETON_ID = "singleton";

// Deliberately NOT `as const`: that would make the object readonly, and
// Prisma's generated `select` types expect a mutable object literal — the
// mismatch surfaces as a confusing TS2559 rather than anything that points at
// the real cause.
//
// Identity only. Rates live on Campaign, because how much tax to charge is a
// property of the event, not of the company issuing the invoice.
export const GST_SETTINGS_SELECT = {
  gstEnabled: true,
  gstin: true,
  gstLegalName: true,
};

/** Reads the platform GST settings, or null if the settings row has never
 *  been created. Callers must treat null as "GST is off" — resolveTicketTypeGst()
 *  already does, so passing the null straight through is correct and is the
 *  intended usage. Deliberately does NOT create the row: a read on the public
 *  checkout path shouldn't write. */
export async function getGstSettings(): Promise<GstSettings | null> {
  return prisma.siteSettings.findUnique({
    where: { id: SINGLETON_ID },
    select: GST_SETTINGS_SELECT,
  });
}

/** Reads settings and creates the row if absent — for the admin screens,
 *  which need something to render and edit. Includes the invoice series,
 *  which the public read path has no use for. */
export async function getOrCreateGstSettings() {
  return prisma.siteSettings.upsert({
    where: { id: SINGLETON_ID },
    create: { id: SINGLETON_ID },
    update: {},
    select: { ...GST_SETTINGS_SELECT, invoicePrefix: true, invoiceSequence: true },
  });
}
