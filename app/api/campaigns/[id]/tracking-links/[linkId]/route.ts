import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { trackingLinkPublicUrl } from "@/lib/tracking-links";
import { writeAuditLog } from "@/lib/audit";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; linkId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TRACKING_LINKS);
  if ("error" in auth) return auth.error;

  try {
    const link = await prisma.trackingLink.findUnique({ where: { id: params.linkId } });
    if (!link || link.campaignId !== params.id) return NextResponse.json({ error: "Tracking link not found." }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const str = (v: unknown): string | null | undefined => (v === undefined ? undefined : typeof v === "string" && v.trim() ? v.trim() : null);

    const data: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim();
    // Deliberately no `slug` field accepted here — it's baked into an
    // already-shared /go/<slug> URL, so it's set once at creation
    // (lib/tracking-links.ts) and never changed afterward.
    if ("utmSource" in body) data.utmSource = str(body.utmSource);
    if ("utmMedium" in body) data.utmMedium = str(body.utmMedium);
    if ("utmCampaign" in body) data.utmCampaign = str(body.utmCampaign);
    if ("utmContent" in body) data.utmContent = str(body.utmContent);
    if ("utmTerm" in body) data.utmTerm = str(body.utmTerm);
    if (typeof body.active === "boolean") data.active = body.active;

    const updated = await prisma.trackingLink.update({ where: { id: link.id }, data });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of Object.keys(data)) {
      const beforeVal = (link as unknown as Record<string, unknown>)[key];
      const afterVal = (updated as unknown as Record<string, unknown>)[key];
      if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
        before[key] = beforeVal;
        after[key] = afterVal;
      }
    }
    if (Object.keys(after).length > 0) {
      await writeAuditLog({ actor: auth.actor, action: "TRACKING_LINK_UPDATED", entityType: "TrackingLink", entityId: link.id, campaignId: params.id, before, after });
    }

    return NextResponse.json({ link: { ...updated, url: trackingLinkPublicUrl(updated.slug) } });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update tracking link.");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; linkId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TRACKING_LINKS);
  if ("error" in auth) return auth.error;

  try {
    const link = await prisma.trackingLink.findUnique({
      where: { id: params.linkId },
      include: { _count: { select: { analyticsEvents: true, orders: true } } },
    });
    if (!link || link.campaignId !== params.id) return NextResponse.json({ error: "Tracking link not found." }, { status: 404 });

    // Once a link has real click/order history against it, hard-deleting
    // would silently strip attribution off those historical rows (Order/
    // AnalyticsEvent both null out trackingLinkId on delete) — block that
    // and point the admin at deactivating instead, same pattern as ticket
    // phases/group packages once they have real orders.
    if (link._count.analyticsEvents > 0 || link._count.orders > 0) {
      return NextResponse.json(
        { error: "This link already has clicks or purchases recorded — deactivate it instead of deleting it, to keep that history intact." },
        { status: 409 }
      );
    }

    await prisma.trackingLink.delete({ where: { id: link.id } });

    await writeAuditLog({ actor: auth.actor, action: "TRACKING_LINK_DELETED", entityType: "TrackingLink", entityId: link.id, campaignId: params.id, before: { name: link.name, slug: link.slug } });

    return NextResponse.json({ success: true });
  } catch (err) {
    return prismaErrorResponse(err, "Could not delete tracking link.");
  }
}
