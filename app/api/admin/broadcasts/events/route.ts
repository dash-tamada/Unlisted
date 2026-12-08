import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, CAPABILITIES } from "@/lib/permissions";
import { visibleCampaignsWhere } from "@/lib/broadcast-contacts";

/** Events this actor may pick from — used for BOTH "select existing
 *  customer data from previous events by selecting events" (the audience
 *  source) and "select the event" (the Book Now target), since both are the
 *  same underlying question: which events can this actor see. An Event
 *  Partner sees only their own organization's events; a Super Admin sees
 *  every real event (standalone On Ground Activities excluded — see
 *  visibleCampaignsWhere). */
export async function GET(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const events = await prisma.campaign.findMany({
    where: visibleCampaignsWhere(auth.actor),
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      startDate: true,
      // The event's own poster — "Events Image" in the campaign wizard,
      // same field used on event cards across the storefront (Upcoming/Past
      // rows, /events grid). This is what the Campaign broadcast composer
      // defaults its header image to once an event is picked ("for image
      // use event image") — eventDetailBannerUrl is the fallback for an
      // event that only ever set the wide details-page hero and never the
      // card poster.
      eventBannerUrl: true,
      eventDetailBannerUrl: true,
      organization: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return NextResponse.json({
    events: events.map((e) => ({
      id: e.id,
      name: e.name,
      code: e.code,
      status: e.status,
      startDate: e.startDate,
      organizationName: e.organization?.name ?? null,
      imageUrl: e.eventBannerUrl || e.eventDetailBannerUrl || null,
    })),
  });
}
