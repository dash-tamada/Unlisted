import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { getPaidBuyersForCampaign, CUSTOM_MESSAGE_MAX_LENGTH } from "@/lib/event-feedback";
import { sendPinnacleCustomMessage } from "@/lib/pinnacle-whatsapp";
import { getCustomMessageCategory, getCustomMessageRatePaise, computeCustomMessageCostPaise } from "@/lib/whatsapp-billing";

// Same bounded-concurrency reasoning as feedback-form/send/route.ts.
const CONCURRENCY = 5;

/** Send log for the Custom Message composer — newest first, capped at 50,
 *  plus all-time totals (across every send for this event, not just the
 *  capped 50) for the summary shown above the table. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const [messages, totals] = await Promise.all([
    prisma.eventCustomMessage.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.eventCustomMessage.aggregate({
      where: { campaignId: params.id },
      _sum: { recipientCount: true, costPaise: true },
    }),
  ]);
  return NextResponse.json({
    messages,
    totals: { sent: totals._sum.recipientCount || 0, costPaise: totals._sum.costPaise || 0 },
  });
}

/** Sends a free-text message (capped at CUSTOM_MESSAGE_MAX_LENGTH chars) to
 *  every PAID ticket buyer of this event, wrapped in the
 *  `event_custom_message` Pinnacle template — a Header showing the event
 *  name, a body that greets each buyer by name before the message, and a
 *  sign-off naming the organiser (see
 *  lib/pinnacle-whatsapp.ts#sendPinnacleCustomMessage; Meta never allows a
 *  truly free-text send). Logs one EventCustomMessage row per send as both
 *  the on-screen history and an audit trail. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { id: true, name: true, organizerName: true, organizationId: true },
  });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  // organizerName is a free-text, optional field (Campaign.organizerName —
  // "Presented by ...") that not every event fills in. Fall back to the
  // event name itself so the sign-off always reads sensibly rather than
  // printing "- " with nothing after it.
  const eventName = campaign.name;
  const organizerName = campaign.organizerName?.trim() || eventName;

  const body = await req.json().catch(() => null);
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!text) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  if (text.length > CUSTOM_MESSAGE_MAX_LENGTH) {
    return NextResponse.json({ error: `Message must be ${CUSTOM_MESSAGE_MAX_LENGTH} characters or fewer.` }, { status: 400 });
  }

  const buyers = await getPaidBuyersForCampaign(params.id);
  if (buyers.length === 0) {
    return NextResponse.json({ error: "No ticket purchasers found for this event yet." }, { status: 400 });
  }

  let sent = 0;
  let failed = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < buyers.length) {
      const buyer = buyers[cursor++];
      try {
        await sendPinnacleCustomMessage({
          toE164: buyer.mobile,
          eventName,
          buyerName: buyer.name,
          organizerName,
          body: text,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error("[messages/send] failed for one recipient", err instanceof Error ? err.message : err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, buyers.length) }, worker));

  const sentByName = auth.actor.kind === "platform-admin" ? auth.actor.name ?? null : auth.actor.staffUser.name;

  // Cost tracking — see lib/whatsapp-billing.ts's own comment for why the
  // category is a manually-set platform fact rather than something looked
  // up from Pinnacle/Meta, and why it's snapshotted onto this row instead
  // of read fresh whenever the history is displayed later.
  const category = await getCustomMessageCategory();
  const ratePaise = await getCustomMessageRatePaise(campaign.organizationId, category);
  const costPaise = computeCustomMessageCostPaise(sent, ratePaise);

  const record = await prisma.eventCustomMessage.create({
    data: {
      campaignId: params.id,
      body: text,
      recipientCount: sent,
      failedCount: failed,
      sentByName,
      category,
      costPaise,
    },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "SENT_CUSTOM_MESSAGE",
    entityType: "Campaign",
    entityId: campaign.id,
    campaignId: campaign.id,
    after: { recipientCount: sent, failedCount: failed, total: buyers.length },
  });

  return NextResponse.json({ ok: true, sent, failed, total: buyers.length, message: record });
}
