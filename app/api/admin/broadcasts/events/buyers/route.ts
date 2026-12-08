import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, CAPABILITIES } from "@/lib/permissions";
import { visibleCampaignsWhere, getPaidBuyersForCampaigns } from "@/lib/broadcast-contacts";

/** Pulls the distinct PAID-buyer contact list for one or more past events —
 *  "select existing customer data from previous events by selecting
 *  events." Pass `?ids=id1,id2,...`; every id is re-checked against
 *  visibleCampaignsWhere so an actor can never pull another organization's
 *  buyers by guessing/tampering with an id client-side. */
export async function GET(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const idsParam = req.nextUrl.searchParams.get("ids") || "";
  const requestedIds = Array.from(new Set(idsParam.split(",").map((s) => s.trim()).filter(Boolean)));
  if (requestedIds.length === 0) {
    return NextResponse.json({ error: "Select at least one event." }, { status: 400 });
  }

  const allowed = await prisma.campaign.findMany({
    where: { id: { in: requestedIds }, ...visibleCampaignsWhere(auth.actor) },
    select: { id: true },
  });
  const allowedIds = allowed.map((c) => c.id);
  if (allowedIds.length === 0) {
    return NextResponse.json({ error: "None of the selected events were found, or you don't have access to them." }, { status: 404 });
  }

  const buyers = await getPaidBuyersForCampaigns(allowedIds);
  return NextResponse.json({ contacts: buyers.map((b) => ({ fullName: b.name, mobile: b.mobile, source: "Past event buyer" })) });
}
