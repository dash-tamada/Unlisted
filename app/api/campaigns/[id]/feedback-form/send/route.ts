import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { getPaidBuyersForCampaign, feedbackFormPublicUrl } from "@/lib/event-feedback";
import { sendPinnacleFeedbackInvite } from "@/lib/pinnacle-whatsapp";
import { getCustomMessageRatePaise, computeFeedbackInviteCostPaise } from "@/lib/whatsapp-billing";

// Bounded-concurrency send loop, not sequential and not all-at-once:
// Pinnacle has no documented bulk-send endpoint, so this is one template
// send per recipient, but an event can have hundreds of buyers — sending
// one at a time would make this route time out, and firing all of them at
// once would hammer Pinnacle/Meta. 5 in flight is a conservative middle
// ground with no measurement behind it yet; tighten or loosen if Pinnacle
// reports rate-limit errors in practice.
const CONCURRENCY = 5;

/** Send log for the Feedback Form tab — mirrors messages/route.ts's GET for
 *  Custom Message, newest first, capped at 50, plus all-time totals. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const [sends, totals] = await Promise.all([
    prisma.eventFeedbackInviteSend.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.eventFeedbackInviteSend.aggregate({
      where: { campaignId: params.id },
      _sum: { recipientCount: true, costPaise: true },
    }),
  ]);
  return NextResponse.json({
    sends,
    totals: { sent: totals._sum.recipientCount || 0, costPaise: totals._sum.costPaise || 0 },
  });
}

/** Sends the saved feedback form's invite link to every one of this event's
 *  PAID ticket buyers over WhatsApp. Requires the `event_feedback_invite`
 *  Pinnacle/Meta template to be approved first (see the template text
 *  handed to the customer) — a missing/unapproved template surfaces as
 *  every send failing, reflected in `failed` below rather than a hard
 *  error, so a partial buyer list still gets through if only some sends
 *  fail transiently. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const [campaign, form] = await Promise.all([
    prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true, name: true, code: true, organizationId: true } }),
    prisma.eventFeedbackForm.findUnique({ where: { campaignId: params.id } }),
  ]);
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!form) return NextResponse.json({ error: "Build and save the feedback form first." }, { status: 400 });
  if (!form.isOpen) return NextResponse.json({ error: "This form is currently closed to responses — reopen it first." }, { status: 400 });

  const buyers = await getPaidBuyersForCampaign(params.id);
  if (buyers.length === 0) {
    return NextResponse.json({ error: "No ticket purchasers found for this event yet." }, { status: 400 });
  }

  const url = feedbackFormPublicUrl(campaign.code);
  const eventName = campaign.name; // hoisted out of the closure below — TS
  // can't carry the `campaign` non-null narrowing from the guard above into
  // the nested worker() function, even though campaign is a const.
  let sent = 0;
  let failed = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < buyers.length) {
      const buyer = buyers[cursor++];
      try {
        await sendPinnacleFeedbackInvite({
          toE164: buyer.mobile,
          buyerName: buyer.name,
          eventName,
          feedbackUrl: url,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error("[feedback-form/send] failed for one recipient", err instanceof Error ? err.message : err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, buyers.length) }, worker));

  await prisma.eventFeedbackForm.update({ where: { id: form.id }, data: { lastSentAt: new Date() } });

  const sentByName = auth.actor.kind === "platform-admin" ? auth.actor.name ?? null : auth.actor.staffUser.name;

  // Cost tracking — event_feedback_invite is always Utility (it's never had
  // the Marketing-reclassification problem the Custom Message template
  // has), so unlike getCustomMessageCategory() this doesn't need a
  // Settings-driven lookup, just the category name for the rate lookup and
  // for what gets snapshotted onto this row.
  const category = "UTILITY" as const;
  const ratePaise = await getCustomMessageRatePaise(campaign.organizationId, category);
  const costPaise = computeFeedbackInviteCostPaise(sent, ratePaise);

  const record = await prisma.eventFeedbackInviteSend.create({
    data: {
      campaignId: campaign.id,
      recipientCount: sent,
      failedCount: failed,
      sentByName,
      category,
      costPaise,
    },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "SENT_FEEDBACK_FORM_INVITE",
    entityType: "Campaign",
    entityId: campaign.id,
    campaignId: campaign.id,
    after: { sent, failed, total: buyers.length },
  });

  return NextResponse.json({ ok: true, sent, failed, total: buyers.length, send: record });
}
