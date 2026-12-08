import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/** Super Admin's "Event Partners" list (spec section 21) — every
 *  organization on the platform with the counts/sales the list table needs.
 *  Platform-admin only: requirePlatformAdminSession() explicitly rejects an
 *  Event Partner/Partner Admin session (unlike the plain
 *  requireAdminSession(), which now also accepts those roles so they can
 *  reach /admin at all) — an org actor has no business seeing other
 *  companies. */
export async function GET() {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const orgs = await prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { campaigns: true, members: true } },
      campaigns: { select: { status: true, approvalStatus: true } },
    },
  });

  const orderSums = await prisma.order.groupBy({
    by: ["campaignId"],
    where: { status: "PAID", campaign: { organizationId: { not: null } } },
    _sum: { totalPaise: true },
  });
  // campaigns included above only carry status/approvalStatus (enough for
  // the counts) — a second lightweight query maps campaignId -> orgId so
  // the PAID-order sums above can be attributed per organization without
  // an N+1 query per org.
  const campaignIdToOrg = new Map<string, string>();
  const allCampaigns = await prisma.campaign.findMany({
    where: { organizationId: { not: null }, deletedAt: null },
    select: { id: true, organizationId: true },
  });
  for (const c of allCampaigns) {
    if (c.organizationId) campaignIdToOrg.set(c.id, c.organizationId);
  }
  const revenueByOrg = new Map<string, number>();
  for (const row of orderSums) {
    const orgId = campaignIdToOrg.get(row.campaignId);
    if (!orgId) continue;
    revenueByOrg.set(orgId, (revenueByOrg.get(orgId) || 0) + (row._sum.totalPaise || 0));
  }

  return NextResponse.json({
    organizations: orgs.map((org) => ({
      id: org.id,
      name: org.name,
      contactName: org.contactName,
      contactMobile: org.contactMobile,
      contactEmail: org.contactEmail,
      city: org.city,
      status: org.status,
      companySetupCompleted: !!org.companySetupCompletedAt,
      totalEvents: org._count.campaigns,
      liveEvents: org.campaigns.filter((c) => c.status === "LIVE").length,
      pendingApprovalEvents: org.campaigns.filter((c) => c.approvalStatus === "PENDING_APPROVAL" || c.approvalStatus === "PENDING_REAPPROVAL").length,
      teamCount: org._count.members,
      revenue: (revenueByOrg.get(org.id) || 0) / 100,
      createdAt: org.createdAt,
    })),
  });
}
