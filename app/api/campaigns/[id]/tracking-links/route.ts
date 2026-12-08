import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { generateUniqueTrackingLinkSlug, trackingLinkPublicUrl } from "@/lib/tracking-links";
import { ANALYTICS_EVENT_TYPES } from "@/lib/analytics-events";
import { writeAuditLog } from "@/lib/audit";

// Trackable promotional links (spec section 3) — "WhatsApp Promotion",
// "Influencer A" — each with its own UTM configuration and a short
// /go/<slug> URL that logs a TRACKING_LINK_CLICK before redirecting to the
// event page (see app/go/[slug]/route.ts). Stats here are always computed
// live from AnalyticsEvent/Order, matching the TrackingLink schema
// comment's "never stored as a counter" design — so they can't drift from
// what actually happened.

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TRACKING_LINKS);
  if ("error" in auth) return auth.error;

  try {
    const links = await prisma.trackingLink.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      include: { createdByStaff: { select: { name: true } } },
    });
    const linkIds = links.map((l) => l.id);

    const [clickCounts, visitorRows, orderStats, registrationStats] = await Promise.all([
      prisma.analyticsEvent.groupBy({
        by: ["trackingLinkId"],
        where: { trackingLinkId: { in: linkIds }, eventType: ANALYTICS_EVENT_TYPES.TRACKING_LINK_CLICK },
        _count: { _all: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { trackingLinkId: { in: linkIds }, eventType: ANALYTICS_EVENT_TYPES.TRACKING_LINK_CLICK },
        select: { trackingLinkId: true, sessionId: true },
        distinct: ["trackingLinkId", "sessionId"],
      }),
      prisma.order.groupBy({
        by: ["trackingLinkId"],
        where: { trackingLinkId: { in: linkIds }, status: "PAID" },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      // Registrations attributed to each link — the REGISTRATION-event analog
      // of a paid Order (excludes REJECTED so a link's count reflects real,
      // still-valid registrations).
      prisma.eventRegistration.groupBy({
        by: ["trackingLinkId"],
        where: { trackingLinkId: { in: linkIds }, status: { not: "REJECTED" } },
        _count: { _all: true },
      }),
    ]);

    const clicksByLink = new Map(clickCounts.map((c) => [c.trackingLinkId, c._count._all]));
    const visitorsByLink = new Map<string, number>();
    for (const row of visitorRows) {
      if (!row.trackingLinkId) continue;
      visitorsByLink.set(row.trackingLinkId, (visitorsByLink.get(row.trackingLinkId) ?? 0) + 1);
    }
    const orderStatsByLink = new Map(orderStats.map((o) => [o.trackingLinkId, { purchases: o._count._all, revenue: o._sum.totalAmount ?? 0 }]));
    const registrationsByLink = new Map(registrationStats.map((r) => [r.trackingLinkId, r._count._all]));

    return NextResponse.json({
      links: links.map((l) => ({
        id: l.id,
        name: l.name,
        slug: l.slug,
        url: trackingLinkPublicUrl(l.slug),
        utmSource: l.utmSource,
        utmMedium: l.utmMedium,
        utmCampaign: l.utmCampaign,
        utmContent: l.utmContent,
        utmTerm: l.utmTerm,
        active: l.active,
        createdByName: l.createdByStaff?.name ?? null,
        createdAt: l.createdAt,
        clicks: clicksByLink.get(l.id) ?? 0,
        visitors: visitorsByLink.get(l.id) ?? 0,
        purchases: orderStatsByLink.get(l.id)?.purchases ?? 0,
        revenue: orderStatsByLink.get(l.id)?.revenue ?? 0,
        registrations: registrationsByLink.get(l.id) ?? 0,
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load tracking links.");
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TRACKING_LINKS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2) return NextResponse.json({ error: "Enter a name for this link." }, { status: 400 });

    const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
    const slug = await generateUniqueTrackingLinkSlug(name);

    const createdByStaffId = auth.actor.kind === "staff" ? auth.actor.staffUser.id : null;

    const link = await prisma.trackingLink.create({
      data: {
        campaignId: params.id,
        name,
        slug,
        utmSource: str(body.utmSource),
        utmMedium: str(body.utmMedium),
        utmCampaign: str(body.utmCampaign),
        utmContent: str(body.utmContent),
        utmTerm: str(body.utmTerm),
        createdByStaffId,
      },
    });

    await writeAuditLog({
      actor: auth.actor,
      action: "TRACKING_LINK_CREATED",
      entityType: "TrackingLink",
      entityId: link.id,
      campaignId: params.id,
      after: { name: link.name, slug: link.slug, utmSource: link.utmSource, utmMedium: link.utmMedium, utmCampaign: link.utmCampaign },
    });

    return NextResponse.json({ link: { ...link, url: trackingLinkPublicUrl(link.slug) } }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not create tracking link.");
  }
}
