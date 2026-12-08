import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, broadcastOrganizationScope, CAPABILITIES } from "@/lib/permissions";
import { visibleCampaignsWhere } from "@/lib/broadcast-contacts";
import { getBroadcastRatePaise, computeBroadcastCostPaise } from "@/lib/whatsapp-billing";
import { sendPinnacleCampaignBroadcast, sendPinnaclePaymentInfoBroadcast } from "@/lib/pinnacle-whatsapp";
import { normalizeWhatsAppNumber } from "@/lib/twilio";
import { writeAuditLog } from "@/lib/audit";

// Same bounded-concurrency reasoning as app/api/campaigns/[id]/messages and
// feedback-form/send — one Pinnacle template send per recipient, no bulk
// endpoint, and a broadcast's audience can be much larger than one event's
// ticket buyers, so this matters even more here.
const CONCURRENCY = 5;

const MESSAGE_MAX_LENGTH = 700; // leaves room for the template's own greeting/sign-off text, same margin reasoning as CUSTOM_MESSAGE_MAX_LENGTH
const PAYMENT_INFO_LABEL = "Payment information (fixed template)";
const MAX_RECIPIENTS = 20_000; // sane hard cap — a request this large would need pagination/background processing anyway

/** List this actor's visible Campaign broadcasts (own org only for an Event
 *  Partner/scoped STAFF, every organization's for a Super Admin), newest
 *  first, plus all-time totals for the summary line — same
 *  {rows,totals}-shape convention as the Custom Message / Feedback Invite
 *  send logs (app/api/campaigns/[id]/messages, .../feedback-form/send). */
export async function GET(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const scope = broadcastOrganizationScope(auth.actor);
  const where = scope.restricted ? { organizationId: scope.organizationId } : {};

  const [broadcasts, totals] = await Promise.all([
    prisma.whatsAppBroadcast.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { promotedCampaign: { select: { id: true, name: true, code: true } } },
    }),
    prisma.whatsAppBroadcast.aggregate({ where, _sum: { recipientCount: true, costPaise: true } }),
  ]);

  return NextResponse.json({
    broadcasts,
    totals: { sent: totals._sum.recipientCount || 0, costPaise: totals._sum.costPaise || 0 },
  });
}

type RecipientInput = { name?: string; mobile: string };

/** Creates a broadcast and sends it immediately — there's no "save as draft,
 *  send later" step in the spec, so unlike EventFeedbackForm this has no
 *  separate create-then-send routes. Body:
 *    { name?, promotedCampaignId, messageText, imageUrl?, recipients: [{name?, mobile}] }
 *  `recipients` is the audience the client has ALREADY assembled from
 *  whichever of the three sources it used (fresh upload, past-event buyers,
 *  Master Data picks) and deduped client-side for display — this route
 *  re-normalizes and re-dedupes server-side regardless, since a client-side
 *  count is a courtesy, never the source of truth for what gets billed. */
export async function POST(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 200) : `Campaign ${new Date().toLocaleDateString("en-IN")}`;
  const promotedCampaignId = typeof body?.promotedCampaignId === "string" ? body.promotedCampaignId : "";
  // EVENT_PROMO (default) = free-text message + Book Now button.
  // PAYMENT_INFO = fixed-wording template, poster image carries the details,
  // no button — messageText isn't used (a fixed label is stored instead so the
  // history row still reads sensibly).
  const kind: "EVENT_PROMO" | "PAYMENT_INFO" = body?.kind === "PAYMENT_INFO" ? "PAYMENT_INFO" : "EVENT_PROMO";
  const messageText =
    kind === "PAYMENT_INFO"
      ? PAYMENT_INFO_LABEL
      : typeof body?.messageText === "string"
        ? body.messageText.trim()
        : "";
  const imageUrl = typeof body?.imageUrl === "string" && body.imageUrl.trim() ? body.imageUrl.trim() : null;
  const rawRecipients: RecipientInput[] = Array.isArray(body?.recipients) ? body.recipients : [];

  if (!promotedCampaignId) {
    return NextResponse.json({ error: "Select which event this campaign should promote." }, { status: 400 });
  }
  if (!messageText) {
    return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  }
  if (kind === "PAYMENT_INFO" && !imageUrl) {
    return NextResponse.json({ error: "Upload the payment-information image first — it carries the details." }, { status: 400 });
  }
  if (messageText.length > MESSAGE_MAX_LENGTH) {
    return NextResponse.json({ error: `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.` }, { status: 400 });
  }
  if (rawRecipients.length === 0) {
    return NextResponse.json({ error: "Add at least one recipient — upload a sheet, or pick from past events / Master Data." }, { status: 400 });
  }
  if (rawRecipients.length > MAX_RECIPIENTS) {
    return NextResponse.json({ error: `A single campaign can't send to more than ${MAX_RECIPIENTS.toLocaleString("en-IN")} recipients.` }, { status: 400 });
  }

  // The promoted event must be one this actor can actually see — an Event
  // Partner picking another partner's event (or a platform-only event) is
  // rejected here, not just hidden from the picker UI, since the client's
  // own list can't be trusted as the access boundary.
  const promotedCampaign = await prisma.campaign.findFirst({
    where: { id: promotedCampaignId, ...visibleCampaignsWhere(actor) },
    select: { id: true, name: true, code: true },
  });
  if (!promotedCampaign) {
    return NextResponse.json({ error: "That event wasn't found, or you don't have access to it." }, { status: 404 });
  }

  // Re-normalize + dedupe by mobile server-side (see the function doc above
  // for why the client's own count is never trusted as final).
  const byMobile = new Map<string, string>();
  for (const r of rawRecipients) {
    const normalized = normalizeWhatsAppNumber(String(r?.mobile ?? ""));
    if (!normalized) continue;
    const name = typeof r?.name === "string" && r.name.trim() ? r.name.trim() : "";
    if (!byMobile.has(normalized) || name) byMobile.set(normalized, name || byMobile.get(normalized) || "");
  }
  const recipients = Array.from(byMobile, ([mobile, recipientName]) => ({ mobile, name: recipientName }));
  if (recipients.length === 0) {
    return NextResponse.json({ error: "None of the recipients had a valid mobile number." }, { status: 400 });
  }

  // Book Now button target — see lib/slug.ts#eventStorefrontPublicUrl and
  // lib/pinnacle-whatsapp.ts#sendPinnacleCampaignBroadcast's own comment for
  // why this is built as a suffix rather than the full URL.
  const eventUrlSuffix = `${promotedCampaign.code}/event`;

  const scope = broadcastOrganizationScope(actor);
  // See app/api/admin/broadcasts/contacts/import/route.ts's comment on the
  // same check — "__none__" is a filter-only sentinel, never a value to
  // persist onto a real FK column.
  if (scope.restricted && scope.organizationId === "__none__") {
    return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 403 });
  }
  const organizationId = scope.restricted ? scope.organizationId : null;

  let sent = 0;
  let failed = 0;
  let cursor = 0;
  const results: { name: string | null; mobile: string; status: "SENT" | "FAILED"; error: string | null }[] = [];

  async function worker() {
    while (cursor < recipients.length) {
      const r = recipients[cursor++];
      try {
        if (kind === "PAYMENT_INFO") {
          await sendPinnaclePaymentInfoBroadcast({
            toE164: r.mobile,
            recipientName: r.name || "there",
            imageUrl: imageUrl!,
          });
        } else {
          await sendPinnacleCampaignBroadcast({
            toE164: r.mobile,
            recipientName: r.name || "there",
            messageText,
            imageUrl: imageUrl || undefined,
            eventUrlSuffix,
          });
        }
        sent++;
        results.push({ name: r.name || null, mobile: r.mobile, status: "SENT", error: null });
      } catch (err) {
        failed++;
        const message = err instanceof Error ? err.message : "Send failed";
        results.push({ name: r.name || null, mobile: r.mobile, status: "FAILED", error: message });
        console.error("[broadcasts] failed for one recipient", message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, recipients.length) }, worker));

  const sentByName = actor.kind === "platform-admin" ? actor.name ?? null : actor.staffUser.name;
  const ratePaise = await getBroadcastRatePaise(organizationId);
  const costPaise = computeBroadcastCostPaise(sent, ratePaise);

  const broadcast = await prisma.whatsAppBroadcast.create({
    data: {
      name,
      organizationId,
      promotedCampaignId,
      messageText,
      imageUrl,
      recipientCount: sent,
      failedCount: failed,
      sentByName,
      costPaise,
      status: sent > 0 ? "COMPLETE" : "FAILED",
      recipients: { create: results.map((r) => ({ name: r.name, mobile: r.mobile, status: r.status, error: r.error })) },
    },
    include: { promotedCampaign: { select: { id: true, name: true, code: true } } },
  });

  await writeAuditLog({
    actor,
    action: "SENT_CAMPAIGN_BROADCAST",
    entityType: "WhatsAppBroadcast",
    entityId: broadcast.id,
    after: { sent, failed, total: recipients.length, promotedCampaignId, kind },
  });

  return NextResponse.json({ ok: true, sent, failed, total: recipients.length, broadcast });
}
