import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, CAPABILITIES } from "@/lib/permissions";
import { visibleCompanyContactsWhere } from "@/lib/broadcast-contacts";

/** The "select from existing/Master Data contacts" picker for the Campaign
 *  compose flow — CompanyContact rows this actor may see (own
 *  organization's uploads only for an Event Partner/scoped STAFF; every
 *  organization's AND the Super Admin's own Master Data import for a
 *  platform admin — see visibleCompanyContactsWhere's own comment). `q`
 *  searches name/mobile, same convention as lib/master-data.ts's
 *  parseSearchQuery. Capped at 500 per request — this is a picker, not a
 *  paginated export; a partner/admin with more contacts than that should
 *  search rather than scroll one giant list. */
export async function GET(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const q = req.nextUrl.searchParams.get("q")?.trim();
  const where = {
    ...visibleCompanyContactsWhere(auth.actor),
    ...(q ? { OR: [{ fullName: { contains: q, mode: "insensitive" as const } }, { mobile: { contains: q } }] } : {}),
  };

  const contacts = await prisma.companyContact.findMany({
    where,
    select: { id: true, fullName: true, mobile: true, organizationId: true, organization: { select: { name: true } }, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  return NextResponse.json({
    contacts: contacts.map((c) => ({
      id: c.id,
      fullName: c.fullName,
      mobile: c.mobile,
      // "Master Data" (platform-collected, no org) vs. which partner
      // uploaded it — shown so a Super Admin picking from the combined list
      // can tell the two apart, per the spec's "master data contacts" vs
      // "event partner contacts" distinction.
      source: c.organizationId ? c.organization?.name ?? "Event Partner" : "Master Data",
    })),
  });
}
