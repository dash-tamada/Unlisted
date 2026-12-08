import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { recordAnalyticsEventSafe } from "@/lib/analytics";
import { CLIENT_TRACKABLE_EVENT_TYPES, type AnalyticsEventType } from "@/lib/analytics-events";
import { rateLimitByIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// R2-07: every free-form string field gets a fixed ceiling, and metadata a
// serialized-size ceiling, so one forged beacon can't write an
// arbitrarily large row — 128 chars comfortably covers any real UTM value,
// referrer or user-agent-derived string this app actually sends.
const MAX_STRING_LEN = 128;
const MAX_METADATA_BYTES = 2 * 1024;

/** Public, unauthenticated ingestion endpoint for lib/analytics-client.ts's
 *  track(). Only ever records events off the CLIENT_TRACKABLE_EVENT_TYPES
 *  allowlist — a browser can log that it viewed a ticket page or started a
 *  checkout, but can never forge a server-verified event like
 *  PAYMENT_SUCCESS or CHECKIN_SUCCESS through this route, no matter what
 *  eventType a manually-crafted request claims. Never fails loudly: an
 *  analytics beacon that lands as a 200-no-op is preferable to surfacing
 *  errors from a call the page doesn't even wait on. */
export async function POST(req: NextRequest) {
  const limited = await rateLimitByIp(req, "analytics-track", 60, 60);
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => ({}));

    const campaignId = typeof body.campaignId === "string" ? body.campaignId : null;
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : null;
    const eventType = typeof body.eventType === "string" ? body.eventType : null;

    if (!campaignId || !sessionId || !eventType) {
      return NextResponse.json({ error: "campaignId, sessionId, and eventType are required." }, { status: 400 });
    }
    if (sessionId.length > MAX_STRING_LEN || campaignId.length > MAX_STRING_LEN) {
      return NextResponse.json({ error: "Invalid campaignId or sessionId." }, { status: 400 });
    }
    if (!CLIENT_TRACKABLE_EVENT_TYPES.includes(eventType as AnalyticsEventType)) {
      return NextResponse.json({ error: `"${eventType}" cannot be recorded from the client.` }, { status: 400 });
    }

    const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { id: true } });
    if (!campaign) return NextResponse.json({ ok: true }); // unknown/deleted campaign — silently no-op, not an error worth surfacing to a beacon

    const str = (v: unknown): string | null =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, MAX_STRING_LEN) : null;

    let metadata: Record<string, unknown> | null =
      body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : null;
    if (metadata && Buffer.byteLength(JSON.stringify(metadata), "utf8") > MAX_METADATA_BYTES) {
      metadata = null;
    }

    await recordAnalyticsEventSafe({
      campaignId: campaign.id,
      eventType: eventType as AnalyticsEventType,
      sessionId,
      source: str(body.source),
      medium: str(body.medium),
      campaignParam: str(body.campaignParam),
      referrer: str(body.referrer),
      trackingLinkId: str(body.trackingLinkId),
      deviceType: str(body.deviceType),
      platform: str(body.platform),
      browser: str(body.browser),
      ticketTypeId: str(body.ticketTypeId),
      ticketPhaseId: str(body.ticketPhaseId),
      orderId: str(body.orderId),
      metadata,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return prismaErrorResponse(err, "Could not record analytics event.", { exposeDetail: false });
  }
}
