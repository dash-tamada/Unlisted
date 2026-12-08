import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { accessCodeMatches, issueLiveDashboardToken } from "@/lib/live-dashboard-token";

export const dynamic = "force-dynamic";

const MAX_CODE_LEN = 20;

/** Checks a submitted access code for the public Live Dashboard link and,
 *  on a match, issues a signed polling token (see lib/live-dashboard-token.ts)
 *  — the only route in this feature that ever compares the code itself, so
 *  it's the only one that needs brute-force throttling. The GET endpoint
 *  that actually serves counts only ever checks a token's signature. */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    select: { id: true, liveDashboardEnabled: true, liveDashboardAccessCode: true },
  });

  // Same generic 404 whether the campaign doesn't exist, isn't LIVE-enabled
  // for this feature, or has no code yet — never let this endpoint be used
  // to probe which campaign codes exist.
  if (!campaign || !campaign.liveDashboardEnabled || !campaign.liveDashboardAccessCode) {
    return NextResponse.json({ error: "This live dashboard link isn't available." }, { status: 404 });
  }

  // Anti-brute-force: the access code is 6 chars from a 32-character
  // alphabet (~2^30 combinations — see lib/event-code.ts), which only
  // resists guessing if attempts are actually throttled. Two independent
  // limiters: per-IP (stops one attacker hammering) and per-campaign across
  // all IPs (stops a distributed attempt against one specific link).
  const ip = clientIp(req);
  const failClosed = process.env.NODE_ENV === "production";
  const [ipLimit, campaignLimit] = await Promise.all([
    checkRateLimit("public-live-dashboard-verify-ip", ip, 10, 300, { failClosed }),
    checkRateLimit("public-live-dashboard-verify-campaign", campaign.id, 30, 300, { failClosed }),
  ]);
  if (!ipLimit.ok || !campaignLimit.ok) {
    const retryAfterSeconds = Math.max(
      ipLimit.ok ? 0 : ipLimit.retryAfterSeconds,
      campaignLimit.ok ? 0 : campaignLimit.retryAfterSeconds
    );
    return NextResponse.json(
      { error: "Too many attempts — please wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );
  }

  const body = await req.json().catch(() => null);
  const submitted = body && typeof body === "object" ? (body as Record<string, unknown>).code : null;
  if (typeof submitted !== "string" || !submitted.trim() || submitted.length > MAX_CODE_LEN) {
    return NextResponse.json({ error: "Enter the access code." }, { status: 400 });
  }

  if (!accessCodeMatches(submitted, campaign.liveDashboardAccessCode)) {
    return NextResponse.json({ error: "Incorrect code." }, { status: 401 });
  }

  const { token, expiresAt } = issueLiveDashboardToken(campaign.id, campaign.liveDashboardAccessCode);
  return NextResponse.json({ verified: true, token, expiresAt });
}
