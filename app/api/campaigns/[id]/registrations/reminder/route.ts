import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { sendPinnacleEventReminder } from "@/lib/pinnacle-whatsapp";
import { formatLongDateIST, formatTimeIST } from "@/lib/ist-time";

export const maxDuration = 60;

const SEND_CONCURRENCY = 5;

/** Human "starts in …" phrase from now until the event. The reminder
 *  template combines this with the exact date/time, so it just needs to read
 *  naturally ("in 3 hours", "in 2 days", "shortly"). */
function timePhraseUntil(start: Date): string {
  const hours = (start.getTime() - Date.now()) / (1000 * 60 * 60);
  if (hours <= 1.5) return "1 hour";
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}

/**
 * On-demand "event starting soon" WhatsApp reminder — sent to every current
 * registrant (APPROVED / CHECKED_IN) when the admin clicks "Send reminder".
 * Reuses the same approved `event_reminder` template the automated cron uses
 * (sendPinnacleEventReminder), so no new template is needed.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "That event no longer exists." }, { status: 404 });
  if (!campaign.startDate) {
    return NextResponse.json({ error: "Set the event's start date first — the reminder tells guests when it starts." }, { status: 400 });
  }

  const registrants = await prisma.eventRegistration.findMany({
    where: { campaignId: campaign.id, status: { in: ["APPROVED", "CHECKED_IN"] } },
    select: { fullName: true, mobile: true },
  });
  if (registrants.length === 0) {
    return NextResponse.json({ success: true, sent: 0, failed: 0, message: "No registrants to remind yet." });
  }

  const startDate = campaign.startDate;
  const whenText = `${formatLongDateIST(startDate)}, ${formatTimeIST(startDate)}`;
  const timePhrase = timePhraseUntil(startDate);

  let sent = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < registrants.length) {
      const r = registrants[cursor++];
      try {
        await sendPinnacleEventReminder({
          toE164: r.mobile,
          buyerName: r.fullName,
          eventName: campaign!.name,
          eventCode: campaign!.code,
          timePhrase,
          whenText,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error("[registrations/reminder] send failed", r.mobile, err instanceof Error ? err.message : err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, registrants.length) || 1 }, worker));

  return NextResponse.json({ success: true, sent, failed });
}
