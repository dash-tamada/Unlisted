import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { rateLimitByIp } from "@/lib/rate-limit";

const DEVICE_COOKIE_NAME = "goi_device";
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 * 2; // 2 years

/** Toggles the "I'm Interested" tap on the event details page. No login
 *  required — identity is just a random ID in a long-lived cookie, generated
 *  here on first tap if the visitor doesn't have one yet. Tapping again
 *  un-interests (delete), so the button behaves like a like toggle. The
 *  count returned is always a live COUNT() rather than a denormalized
 *  counter, so it can't drift. */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "event-interest", 30, 60);
  if (limited) return limited;

  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  let deviceId = req.cookies.get(DEVICE_COOKIE_NAME)?.value || null;
  if (!deviceId) {
    deviceId = crypto.randomUUID();
  }

  const existing = await prisma.eventInterest.findUnique({
    where: { campaignId_deviceId: { campaignId: campaign.id, deviceId } },
  });

  let interested: boolean;
  if (existing) {
    await prisma.eventInterest.delete({ where: { id: existing.id } });
    interested = false;
  } else {
    await prisma.eventInterest.create({ data: { campaignId: campaign.id, deviceId } });
    interested = true;
  }

  const count = await prisma.eventInterest.count({ where: { campaignId: campaign.id } });

  const res = NextResponse.json({ interested, count });
  res.cookies.set(DEVICE_COOKIE_NAME, deviceId, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: DEVICE_COOKIE_MAX_AGE,
    path: "/",
  });
  return res;
}
