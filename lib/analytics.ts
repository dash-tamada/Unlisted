import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { AnalyticsEventType } from "./analytics-events";

export type AnalyticsContext = {
  sessionId: string;
  userId?: string | null;
  source?: string | null;
  medium?: string | null;
  campaignParam?: string | null;
  referrer?: string | null;
  trackingLinkId?: string | null;
  deviceType?: string | null;
  platform?: string | null;
  browser?: string | null;
};

/** Upserts the (campaignId, sessionId) AnalyticsSession row. First-touch
 *  fields are only ever written once, at creation — they answer "where did
 *  this visitor originally come from", so a later visit via a different
 *  link must never overwrite them. Last-touch fields refresh on every call,
 *  answering "where did they come from most recently" for re-engagement
 *  attribution. Device/platform/browser are captured once (first call) too,
 *  since they describe the device that started the session, not necessarily
 *  the one being used right now if the same sessionId ever got reused
 *  cross-device (rare, but there's no reason to overwrite a real reading
 *  with an ambiguous later one). */
export async function upsertAnalyticsSession(campaignId: string, ctx: AnalyticsContext): Promise<void> {
  const existing = await prisma.analyticsSession.findUnique({
    where: { campaignId_sessionId: { campaignId, sessionId: ctx.sessionId } },
  });

  if (!existing) {
    await prisma.analyticsSession.create({
      data: {
        campaignId,
        sessionId: ctx.sessionId,
        userId: ctx.userId ?? null,
        firstSource: ctx.source ?? null,
        firstMedium: ctx.medium ?? null,
        firstCampaign: ctx.campaignParam ?? null,
        firstReferrer: ctx.referrer ?? null,
        firstTrackingLinkId: ctx.trackingLinkId ?? null,
        lastSource: ctx.source ?? null,
        lastMedium: ctx.medium ?? null,
        lastCampaign: ctx.campaignParam ?? null,
        lastReferrer: ctx.referrer ?? null,
        lastTrackingLinkId: ctx.trackingLinkId ?? null,
        deviceType: ctx.deviceType ?? null,
        platform: ctx.platform ?? null,
        browser: ctx.browser ?? null,
      },
    });
    return;
  }

  await prisma.analyticsSession.update({
    where: { id: existing.id },
    data: {
      // Once a session becomes identified (Customer signs in mid-session),
      // keep that — never revert userId back to null on a later anonymous
      // call from the same tab.
      userId: ctx.userId ?? existing.userId,
      lastSource: ctx.source ?? existing.lastSource,
      lastMedium: ctx.medium ?? existing.lastMedium,
      lastCampaign: ctx.campaignParam ?? existing.lastCampaign,
      lastReferrer: ctx.referrer ?? existing.lastReferrer,
      lastTrackingLinkId: ctx.trackingLinkId ?? existing.lastTrackingLinkId,
    },
  });
}

/** Appends one row to the append-only AnalyticsEvent log and, in the same
 *  call, keeps the visitor's AnalyticsSession attribution up to date — the
 *  one function every tracking call site (client ingestion route, checkout
 *  routes, the webhook, the check-in route) goes through, so session
 *  upsert + event insert never drift out of sync with each other. */
export async function recordAnalyticsEvent(params: {
  campaignId: string;
  eventType: AnalyticsEventType;
  ticketTypeId?: string | null;
  ticketPhaseId?: string | null;
  orderId?: string | null;
  metadata?: Record<string, unknown> | null;
} & AnalyticsContext): Promise<void> {
  await upsertAnalyticsSession(params.campaignId, params);

  await prisma.analyticsEvent.create({
    data: {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      userId: params.userId ?? null,
      eventType: params.eventType,
      ticketTypeId: params.ticketTypeId ?? null,
      ticketPhaseId: params.ticketPhaseId ?? null,
      orderId: params.orderId ?? null,
      trackingLinkId: params.trackingLinkId ?? null,
      source: params.source ?? null,
      medium: params.medium ?? null,
      campaignParam: params.campaignParam ?? null,
      referrer: params.referrer ?? null,
      deviceType: params.deviceType ?? null,
      platform: params.platform ?? null,
      browser: params.browser ?? null,
      metadata: (params.metadata as Prisma.InputJsonValue | undefined) ?? undefined,
    },
  });
}

/** Best-effort wrapper for call sites where tracking must never be allowed
 *  to break the real request it's attached to (payment webhook, checkout,
 *  check-in). Analytics is observability, not a business rule — a DB hiccup
 *  writing an AnalyticsEvent must never fail a ticket issuance or a
 *  check-in. */
export async function recordAnalyticsEventSafe(params: Parameters<typeof recordAnalyticsEvent>[0]): Promise<void> {
  try {
    await recordAnalyticsEvent(params);
  } catch (err) {
    console.error("[analytics] failed to record event", params.eventType, err);
  }
}
