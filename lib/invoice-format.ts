/**
 * Client-safe invoice number formatting.
 *
 * Split from lib/invoice.ts (which imports prisma) so the Settings screen can
 * preview the next invoice number without dragging a database client into the
 * browser bundle — the same split as lib/coupon-math.ts and
 * lib/permissions-constants.ts.
 *
 * Both the preview and the real issuance call this one function, so the
 * number an admin is shown is provably the number that will be issued.
 */

/** Default series prefix when none has been configured in Admin -> Settings. */
export const DEFAULT_INVOICE_PREFIX = "INV";

export function formatInvoiceNumber(prefix: string | null, seq: number): string {
  const cleaned = (prefix || DEFAULT_INVOICE_PREFIX).trim().replace(/\/+$/, "") || DEFAULT_INVOICE_PREFIX;
  return `${cleaned}/${String(seq).padStart(4, "0")}`;
}
