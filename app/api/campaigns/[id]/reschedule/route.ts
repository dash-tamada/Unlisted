import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { parseISTDateTimeLocal, formatLongDateIST, formatTimeIST } from "@/lib/ist-time";
import { normalizeWhatsAppNumber } from "@/lib/twilio";
import { sendPinnacleEventRescheduled } from "@/lib/pinnacle-whatsapp";

const NOTIFY_CONCURRENCY = 5;

/** Reschedule history + how the most recent one's affected buyers have
 *  responded so far — powers the admin Cancel & Reschedule tab. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { cancelledAt: true, startDate: true, venue: true, venueLink: true },
  });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  const history = await prisma.campaignReschedule.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "desc" },
  });
  const latest = history[0] ?? null;

  let tally: { accepted: number; declined: number; pending: number } | null = null;
  if (latest) {
    const [accepted, declined, pending] = await Promise.all([
      prisma.order.count({ where: { rescheduleId: latest.id, rescheduleDecision: "ACCEPTED" } }),
      prisma.order.count({ where: { rescheduleId: latest.id, rescheduleDecision: "DECLINED" } }),
      prisma.order.count({ where: { rescheduleId: latest.id, rescheduleDecision: null } }),
    ]);
    tally = { accepted, declined, pending };
  }

  return NextResponse.json({
    cancelled: !!campaign.cancelledAt,
    currentStartDate: campaign.startDate,
    currentVenue: campaign.venue,
    currentVenueLink: campaign.venueLink,
    history,
    latest,
    tally,
  });
}

/**
 * Proposes a new date/time (and optionally a new venue) for this event.
 * Updates Campaign.startDate/venue/venueLink immediately — the event's date
 * has genuinely changed for everyone, not just for buyers being given a
 * chance to opt out — and creates a CampaignReschedule row that every
 * currently-PAID order is pointed at (Order.rescheduleId), so the buyer's
 * own ticket page knows to ask them to Accept or Decline-and-refund. Sends
 * the event_rescheduled WhatsApp notice to every one of them with a link
 * back to their own order.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { id: true, name: true, cancelledAt: true, startDate: true, venue: true, venueLink: true },
  });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (campaign.cancelledAt) {
    return NextResponse.json({ error: "This event has been cancelled — it can't be rescheduled." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body.newStartDate !== "string" || !body.newStartDate) {
    return NextResponse.json({ error: "Pick the new date and time." }, { status: 400 });
  }
  const newStartDate = parseISTDateTimeLocal(body.newStartDate);
  if (Number.isNaN(newStartDate.getTime())) {
    return NextResponse.json({ error: "That date/time isn't valid." }, { status: 400 });
  }

  const newVenue = typeof body.newVenue === "string" ? body.newVenue.trim().slice(0, 300) || null : campaign.venue;
  const newVenueLink =
    typeof body.newVenueLink === "string" ? body.newVenueLink.trim().slice(0, 1000) || null : campaign.venueLink;
  const reasonNote = typeof body.reasonNote === "string" ? body.reasonNote.trim().slice(0, 500) || null : null;
  const venueChanged = newVenue !== campaign.venue || newVenueLink !== campaign.venueLink;

  // Snapshotted BEFORE the campaign update — this is exactly who gets asked
  // to accept/decline. Anyone who buys a ticket after this point already
  // sees the new date on the storefront and never had a stake in the old one.
  const paidOrders = await prisma.order.findMany({
    where: { campaignId: params.id, status: "PAID" },
    select: { id: true, buyerName: true, buyerMobile: true, publicToken: true },
  });

  const reschedule = await prisma.campaignReschedule.create({
    data: {
      campaignId: params.id,
      previousStartDate: campaign.startDate,
      previousVenue: campaign.venue,
      previousVenueLink: campaign.venueLink,
      newStartDate,
      newVenue,
      newVenueLink,
      venueChanged,
      reasonNote,
    },
  });

  await prisma.$transaction([
    prisma.campaign.update({
      where: { id: params.id },
      data: { startDate: newStartDate, venue: newVenue, venueLink: newVenueLink },
    }),
    prisma.order.updateMany({
      where: { id: { in: paidOrders.map((o) => o.id) } },
      data: { rescheduleId: reschedule.id, rescheduleDecision: null, rescheduleDecidedAt: null },
    }),
  ]);

  const requestedByName = auth.actor.kind === "platform-admin" ? (auth.actor.name ?? null) : auth.actor.staffUser.name;
  await writeAuditLog({
    actor: auth.actor,
    action: "EVENT_RESCHEDULED",
    entityType: "Campaign",
    entityId: params.id,
    campaignId: params.id,
    before: { startDate: campaign.startDate, venue: campaign.venue },
    after: { startDate: newStartDate, venue: newVenue, rescheduleId: reschedule.id, requestedByName },
  });

  // Best-effort, bounded-concurrency notify — same pattern as every other
  // bulk WhatsApp send in this codebase (lib/event-feedback.ts's callers).
  const whenVenuePhrase =
    venueChanged && newVenue
      ? `New date: ${formatLongDateIST(newStartDate)}, ${formatTimeIST(newStartDate)}. New venue: ${newVenue}.`
      : `New date: ${formatLongDateIST(newStartDate)}, ${formatTimeIST(newStartDate)}.`;

  // Hoisted out of `campaign` before worker() below — TS's null-narrowing
  // from the `if (!campaign) return ...` guard above doesn't carry into a
  // nested function's closure (same gotcha already hit in
  // feedback-form/send/route.ts and messages/route.ts), so `campaign.name`
  // inside worker() would still type-check as possibly-null even though it
  // logically can't be.
  const eventName = campaign.name;

  let cursor = 0;
  let notified = 0;
  async function worker() {
    while (cursor < paidOrders.length) {
      const order = paidOrders[cursor++];
      const toE164 = normalizeWhatsAppNumber(order.buyerMobile);
      if (!toE164) continue;
      try {
        await sendPinnacleEventRescheduled({
          toE164,
          buyerName: order.buyerName,
          eventName,
          whenVenuePhrase,
          orderToken: order.publicToken,
        });
        notified++;
      } catch (err) {
        console.error("[reschedule] notify failed", order.id, err instanceof Error ? err.message : err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(NOTIFY_CONCURRENCY, paidOrders.length) || 1 }, worker));

  await prisma.campaignReschedule.update({ where: { id: reschedule.id }, data: { notifiedAt: new Date() } });

  return NextResponse.json({ ok: true, rescheduleId: reschedule.id, totalOrders: paidOrders.length, notified });
}
