import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { campaignPublicUrl } from "@/lib/slug";

export const dynamic = "force-dynamic";

/** The "Get Directions" button target on the `event_reminder` WhatsApp
 *  template (see lib/pinnacle-whatsapp.ts#sendPinnacleEventReminder and
 *  lib/slug.ts#venueDirectionsPublicUrl for why this indirection exists —
 *  short version: Meta template buttons can only vary a fixed URL's
 *  SUFFIX per send, so every event's button points here with its own code
 *  as that suffix, and this route is what actually sends the visitor
 *  somewhere useful). 302s straight to Campaign.venueLink (the admin-set
 *  maps/directions URL) when one is set; falls back to the event's own
 *  public page when it isn't, so the button is never a dead link even for
 *  an event nobody bothered to add a maps link to, and 302s to the
 *  homepage for a code that doesn't resolve to a real event at all (e.g. a
 *  stale/mistyped link) rather than a bare 404. */
export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code },
    select: { code: true, venueLink: true },
  });

  if (!campaign) {
    return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  }

  const dest = campaign.venueLink || campaignPublicUrl(campaign.code);
  return NextResponse.redirect(dest, { status: 302 });
}
