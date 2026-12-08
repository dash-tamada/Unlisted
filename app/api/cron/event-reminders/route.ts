import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { EVENTS_ONLY } from "@/lib/activity-scope";
import { getPaidBuyersForCampaign } from "@/lib/event-feedback";
import { sendPinnacleEventReminder } from "@/lib/pinnacle-whatsapp";
import { formatLongDateIST, formatTimeIST } from "@/lib/ist-time";

/**
 * Vercel Cron target — see vercel.json's "crons" entry. NOT admin-triggered
 * and not gated by lib/permissions.ts (there's no human actor here, only
 * Vercel's scheduler), so auth is a single shared-secret header instead
 * (Vercel's own documented convention: it calls this URL with
 * `Authorization: Bearer ${CRON_SECRET}` when CRON_SECRET is set as an env
 * var on the project). Anyone hitting this route without that header gets a
 * flat 401 — including a genuine cron misfire with no secret configured,
 * which fails CLOSED rather than silently messaging every buyer with no
 * auth at all.
 *
 * What it does each run: finds every ticketed event (EVENTS_ONLY — this
 * never touches standalone On Ground Activities, which have no
 * startDate-driven "the event starts" concept) whose Campaign.startDate has
 * entered the 24-hour or 1-hour reminder window and hasn't had that
 * reminder sent yet (Campaign.reminder24hSentAt / reminder1hSentAt — see
 * their doc comments in prisma/schema.prisma), and WhatsApps every PAID
 * ticket buyer via sendPinnacleEventReminder (which also attaches a "Get
 * Directions" button pointed at the event's own venue — see that
 * function's doc comment and app/venue/[code]/route.ts), then stamps the
 * sent-at field so the next run never re-sends for that event.
 *
 * Window math: reminder24hSentAt fires once startDate is within 24h but
 * still more than 1h away — that upper "more than 1h" bound stops an event
 * created same-day (e.g. the organiser publishes it 40 minutes before it
 * starts) from getting the 24h and 1h reminders back-to-back seconds apart.
 * reminder1hSentAt fires once startDate is within 1h and hasn't passed yet.
 *
 * How often Vercel actually invokes this is set in vercel.json's "crons"
 * entry, not here. The 1-hour window needs a cron that runs at least every
 * 10-15 minutes to land inside it reliably — confirm your Vercel plan
 * allows that frequency (Hobby plans have historically restricted cron
 * frequency; check your dashboard) before relying on this for
 * time-sensitive reminders. See WHATSAPP_TEMPLATES.md for the full
 * plan-frequency note and the fallback (an external scheduler hitting this
 * URL) if your plan can't run this often.
 */

const CONCURRENCY = 5;
const HOUR_MS = 60 * 60 * 1000;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // un-configured = refuse to run, not "allow anyone"
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

type DueCampaign = { id: string; code: string; name: string; startDate: Date | null };

/** Sends one reminder wave (either the 24h or the 1h one) to every campaign
 *  in `campaigns`, then marks each campaign's `markField` regardless of how
 *  many individual sends succeeded — this reminder's WINDOW for that
 *  campaign is done once attempted; retrying on the next tick would just
 *  re-message buyers who already got it. (Same "best-effort, never
 *  double-send" reasoning as app/api/campaigns/[id]/messages/route.ts,
 *  just automatic instead of admin-triggered — see that route for the
 *  human-facing equivalent.) A campaign with zero paid buyers is still
 *  marked so it stops being re-checked every tick. */
async function sendReminderWave(
  campaigns: DueCampaign[],
  timePhrase: "24 hours" | "1 hour",
  markField: "reminder24hSentAt" | "reminder1hSentAt"
): Promise<{ campaignsProcessed: number; totalSent: number; totalFailed: number }> {
  let campaignsProcessed = 0;
  let totalSent = 0;
  let totalFailed = 0;

  for (const campaign of campaigns) {
    if (!campaign.startDate) continue; // can't happen given the where-clause, but keeps TS honest

    const buyers = await getPaidBuyersForCampaign(campaign.id);
    const whenText = `${formatLongDateIST(campaign.startDate)}, ${formatTimeIST(campaign.startDate)}`;

    let sent = 0;
    let failed = 0;
    let cursor = 0;
    async function worker() {
      while (cursor < buyers.length) {
        const buyer = buyers[cursor++];
        try {
          await sendPinnacleEventReminder({
            toE164: buyer.mobile,
            buyerName: buyer.name,
            eventName: campaign.name,
            eventCode: campaign.code,
            timePhrase,
            whenText,
          });
          sent++;
        } catch (err) {
          failed++;
          console.error(
            "[cron/event-reminders] send failed",
            campaign.id,
            timePhrase,
            err instanceof Error ? err.message : err
          );
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, buyers.length) || 1 }, worker));

    await prisma.campaign.update({
      where: { id: campaign.id },
      data: { [markField]: new Date() },
    });

    campaignsProcessed++;
    totalSent += sent;
    totalFailed += failed;
  }

  return { campaignsProcessed, totalSent, totalFailed };
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const in1h = new Date(now.getTime() + HOUR_MS);
  const in24h = new Date(now.getTime() + 24 * HOUR_MS);

  const due24h = await prisma.campaign.findMany({
    where: {
      ...EVENTS_ONLY,
      startDate: { gt: in1h, lte: in24h },
      reminder24hSentAt: null,
    },
    select: { id: true, code: true, name: true, startDate: true },
  });

  const due1h = await prisma.campaign.findMany({
    where: {
      ...EVENTS_ONLY,
      startDate: { gt: now, lte: in1h },
      reminder1hSentAt: null,
    },
    select: { id: true, code: true, name: true, startDate: true },
  });

  const [reminder24h, reminder1h] = await Promise.all([
    sendReminderWave(due24h, "24 hours", "reminder24hSentAt"),
    sendReminderWave(due1h, "1 hour", "reminder1hSentAt"),
  ]);

  console.log("[cron/event-reminders]", JSON.stringify({ reminder24h, reminder1h }));

  return NextResponse.json({ ok: true, reminder24h, reminder1h });
}
