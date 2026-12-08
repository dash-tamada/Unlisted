import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { syncTicketType } from "@/lib/ticket-phases";
import { resolveTicketTypeGst, rupeesToPaise } from "@/lib/gst";
import { getGstSettings } from "@/lib/gst-settings";
import { quoteWithCoupon } from "@/lib/coupons";
import { rateLimitByIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Previews what a coupon does to a pending purchase, so the customer can see
 * the discounted total before committing to pay.
 *
 * ADVISORY ONLY. This route reserves nothing and guarantees nothing — the
 * checkout route re-evaluates the coupon from scratch and claims it
 * atomically, because a limited coupon can be exhausted by someone else in
 * the seconds between previewing and paying. Nothing here is trusted later:
 * the client sends back only the coupon CODE, never the discount amount this
 * route computed.
 *
 * The quantity and package are re-derived server-side from the phase and
 * package rows rather than taken from the request body, so the preview can't
 * be coaxed into quoting a discount against an inflated order value (which
 * would matter for a "minimum order value" coupon).
 */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  // R2-06: this is the natural oracle for guessing coupon codes — a tight
  // per-IP cap makes brute-forcing a code space impractical without
  // affecting a real customer trying two or three codes.
  const limited = await rateLimitByIp(req, "coupon-validate", 15, 60);
  if (limited) return limited;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
    if (!campaign || campaign.status !== "LIVE") {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const couponCode = typeof body.couponCode === "string" ? body.couponCode.trim() : "";
    const ticketPhaseId = typeof body.ticketPhaseId === "string" ? body.ticketPhaseId : null;
    const groupTicketPackageId = typeof body.groupTicketPackageId === "string" ? body.groupTicketPackageId : null;
    const buyerMobile = typeof body.buyerMobile === "string" ? body.buyerMobile.trim() : null;

    if (!ticketPhaseId) return NextResponse.json({ error: "ticketPhaseId is required." }, { status: 400 });

    const phase = await prisma.ticketPhase.findUnique({ where: { id: ticketPhaseId }, include: { ticketType: true } });
    if (!phase || phase.ticketType.campaignId !== campaign.id) {
      return NextResponse.json({ error: "Ticket phase not found for this event." }, { status: 404 });
    }
    await syncTicketType(phase.ticketTypeId);

    // Order value derived server-side, exactly as the checkout route derives
    // it — same rule, same rounding, so the previewed total and the charged
    // total can't diverge.
    let listedRupees: number;
    if (groupTicketPackageId) {
      const pkg = await prisma.groupTicketPackage.findUnique({ where: { id: groupTicketPackageId } });
      if (!pkg || pkg.ticketPhaseId !== ticketPhaseId || !pkg.active) {
        return NextResponse.json({ error: "Group package not found for this phase." }, { status: 404 });
      }
      listedRupees = pkg.finalPrice;
    } else {
      const quantity = Number(body.quantity);
      if (!Number.isFinite(quantity) || quantity < 1) {
        return NextResponse.json({ error: "Enter how many tickets you're buying." }, { status: 400 });
      }
      if (phase.maxPerOrder && quantity > phase.maxPerOrder) {
        return NextResponse.json({ error: "That's more than the maximum tickets allowed per order." }, { status: 400 });
      }
      listedRupees = phase.price * Math.floor(quantity);
    }

    const gst = resolveTicketTypeGst(phase.ticketType, campaign, await getGstSettings());
    const quote = await quoteWithCoupon({
      campaignId: campaign.id,
      grossListedPaise: rupeesToPaise(listedRupees),
      gst,
      ticketTypeId: phase.ticketTypeId,
      ticketPhaseId: phase.id,
      couponCode,
      buyerMobile,
    });

    // A rejected coupon is a 200, not an error status: the response still
    // carries a complete, valid (un-discounted) price breakdown, and the UI
    // needs to render the price and the explanation together.
    return NextResponse.json({
      pricing: quote.breakdown,
      coupon: quote.coupon,
      couponError: quote.couponError,
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not check that coupon.", { exposeDetail: false });
  }
}
