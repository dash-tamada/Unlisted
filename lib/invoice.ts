import { prisma } from "./prisma";
import { formatInvoiceNumber } from "./invoice-format";

/**
 * Tax invoice numbering.
 *
 * GST law requires the invoice series for a supplier to be unique and
 * unbroken. Two properties follow, and both are structural here rather than
 * conventional:
 *
 * 1. NO GAPS FROM ABANDONED CHECKOUTS. A number is issued only when an order
 *    actually reaches PAID — never at order creation. Most orders created by
 *    a ticketing checkout never get paid (the customer closes the Razorpay
 *    overlay), and assigning numbers to those would leave the series full of
 *    holes an auditor would ask about.
 *
 * 2. NO DUPLICATES FROM CONCURRENT PAYMENTS. The counter advances via a
 *    single atomic `increment` on the Campaign row, and the incremented value
 *    is read back from that same statement's result. Two payments settling in
 *    the same millisecond — entirely normal for a popular on-sale, and
 *    routine here because the verify route and the Razorpay webhook both race
 *    to finalize every order — are therefore handed different numbers.
 *    A read-then-write pair would hand them the same one.
 *
 * The unique index on Order.invoiceNumber is the backstop: even if some
 * future caller bypassed this function, the database would refuse the
 * duplicate rather than accept it.
 */

// Formatting lives in lib/invoice-format.ts (pure, no prisma) so the admin
// UI can preview the next number; re-exported here so server callers can keep
// importing everything invoice-related from one place.
export { DEFAULT_INVOICE_PREFIX, formatInvoiceNumber } from "./invoice-format";

export type IssuedInvoice = { invoiceNumber: string; invoiceSeq: number; invoicedAt: Date };

/**
 * Advances the platform's invoice counter and returns the formatted number.
 *
 * The counter is global (SiteSettings), not per-campaign. That's a
 * correctness requirement, not a simplification: the series must be unique
 * across everything a single GSTIN invoices, and a per-event counter would
 * cheerfully issue "INV/0001" for two different events under the same GSTIN
 * — duplicate invoice numbers in the same return.
 *
 * Callers must only invoke this once per order, guarded by the same
 * conditional update that claims the order as PAID — see
 * lib/tickets.ts#finalizePaidOrder, where the claim has already succeeded
 * (and therefore can only succeed once) before this is called.
 */
export async function issueInvoiceNumber(): Promise<IssuedInvoice | null> {
  // Prisma compiles this upsert to a single INSERT ... ON CONFLICT DO UPDATE,
  // and returns the row AFTER the update — so one round-trip both advances
  // the counter and tells us which value we got. That is the entire
  // concurrency guarantee, and it's why this must not be split into a read
  // followed by a write: two payments settling in the same millisecond (
  // routine here, since the verify route and the webhook race to finalize
  // every order) would then be handed the same number.
  const updated = await prisma.siteSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", invoiceSequence: 1 },
    update: { invoiceSequence: { increment: 1 } },
    select: { invoiceSequence: true, invoicePrefix: true },
  });

  const seq = updated.invoiceSequence;

  return {
    invoiceNumber: formatInvoiceNumber(updated.invoicePrefix, seq),
    invoiceSeq: seq,
    invoicedAt: new Date(),
  };
}
