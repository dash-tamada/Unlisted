import { prisma } from "./prisma";

/**
 * Server-side accessor for the platform's cancellation/refund configuration
 * — currently just the gateway-fee deduction. Same "singleton" SiteSettings
 * row the GST identity and social links already live on (see
 * lib/gst-settings.ts's own comment for why that's not a new storage
 * concept).
 */

const SINGLETON_ID = "singleton";

/** Basis points (236 = 2.36%) deducted from a ticket's price before
 *  requesting its refund from Razorpay — see lib/refunds.ts#cancelOrder.
 *  Returns 0 (full refund, no deduction) if the settings row hasn't been
 *  created yet or the admin hasn't set a fee. Deliberately does NOT create
 *  the row: a read on the cancellation path shouldn't write. */
export async function getRefundGatewayFeeBp(): Promise<number> {
  const settings = await prisma.siteSettings.findUnique({
    where: { id: SINGLETON_ID },
    select: { refundGatewayFeeBp: true },
  });
  return settings?.refundGatewayFeeBp ?? 0;
}
