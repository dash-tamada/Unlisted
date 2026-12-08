import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAnalyticsEventSafe } from "@/lib/analytics";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";

export const dynamic = "force-dynamic";

/** The shareable /go/<slug> URL a Tracking Link's creator hands out
 *  (WhatsApp, Instagram bio, a poster's QR). Records a TRACKING_LINK_CLICK
 *  under a freshly generated sessionId, then 302s to the real event page
 *  with that same sessionId stamped on as ?gv_sid= — lib/analytics-client.ts's
 *  getSessionId() adopts it into localStorage on load, so this click and
 *  every funnel step after it (EVENT_PAGE_VIEW, TICKET_SELECTED, ...,
 *  eventual PAYMENT_SUCCESS/CHECKIN_SUCCESS) all attribute back to the
 *  same session instead of the click being an orphaned, disconnected row. */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const home = new URL("/", req.nextUrl.origin);

  const link = await prisma.trackingLink.findUnique({
    where: { slug: params.slug },
    include: { campaign: { select: { code: true, status: true } } },
  });

  if (!link || !link.active || !link.campaign || link.campaign.status !== "LIVE") {
    return NextResponse.redirect(home);
  }

  const sessionId = randomUUID();

  await recordAnalyticsEventSafe({
    campaignId: link.campaignId,
    eventType: ANALYTICS_EVENT_TYPES.TRACKING_LINK_CLICK,
    sessionId,
    trackingLinkId: link.id,
    source: link.utmSource,
    medium: link.utmMedium,
    campaignParam: link.utmCampaign,
    referrer: req.headers.get("referer"),
  });

  // Always land on the event details page (never straight on the register
  // form) — the visitor should see the event first and click Register when
  // ready. The gvlink is carried on the URL AND set as a short-lived cookie
  // below, so it reliably reaches the register route to attribute the
  // registration even across the /event → /event/register hop and reloads
  // (the URL/sessionStorage path alone was proving flaky).
  const dest = new URL(`/campaign/${link.campaign.code}/event`, req.nextUrl.origin);
  dest.searchParams.set("gv_sid", sessionId);
  dest.searchParams.set("gvlink", link.id);
  if (link.utmSource) dest.searchParams.set("utm_source", link.utmSource);
  if (link.utmMedium) dest.searchParams.set("utm_medium", link.utmMedium);
  if (link.utmCampaign) dest.searchParams.set("utm_campaign", link.utmCampaign);
  if (link.utmContent) dest.searchParams.set("utm_content", link.utmContent);
  if (link.utmTerm) dest.searchParams.set("utm_term", link.utmTerm);

  const res = NextResponse.redirect(dest, { status: 302 });
  // Last-touch attribution cookie — the register route reads this as a
  // reliable fallback when the client-side gvlink didn't make it through.
  // Short-lived (2h) so a registration much later isn't mis-attributed.
  res.cookies.set("gv_link", link.id, {
    path: "/",
    maxAge: 2 * 60 * 60,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
