import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimitByIp } from "@/lib/rate-limit";
import { verifyLiveDashboardToken } from "@/lib/live-dashboard-token";
import { getLiveDashboardSummary } from "@/lib/live-dashboard";

// Polled by the public display page every few seconds — must never be
// cached, same reasoning as the admin route this mirrors.
export const dynamic = "force-dynamic";

const TOKEN_HEADER = "x-ld-token";

/** Counts-only public endpoint behind the Live Dashboard link. Never
 *  returns the registrations/tickets detail lists — only the same
 *  aggregate summary the admin route computes (via lib/live-dashboard.ts),
 *  so the numbers can never drift between the two, but this route has no
 *  `detail`/`list`/`q` params at all, so there is nothing here that could
 *  ever be made to return a name, mobile number or ticket code. */
export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  // Loose IP limit — this just guards against a runaway poll loop or a
  // scripted scrape, not brute force (the token was already earned via the
  // rate-limited /verify route below). 240/min (not the admin route's much
  // lower budget) because a shared venue Wi-Fi/mobile NAT can put many
  // legitimate viewers behind the same public IP, each polling every 5s.
  const limited = await rateLimitByIp(req, "public-live-dashboard-get", 240, 60);
  if (limited) return limited;

  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    select: {
      id: true,
      name: true,
      eventType: true,
      liveDashboardEnabled: true,
      liveDashboardAccessCode: true,
    },
  });

  if (!campaign || !campaign.liveDashboardEnabled) {
    return NextResponse.json({ error: "not_enabled" }, { status: 404 });
  }

  const token = req.headers.get(TOKEN_HEADER);
  if (!token || !verifyLiveDashboardToken(token, campaign.id, campaign.liveDashboardAccessCode)) {
    // Same response whether no token was sent yet or an old/regenerated one
    // was — the client's only correct reaction to either is "show the code
    // entry screen again."
    return NextResponse.json({ error: "code_required" }, { status: 401 });
  }

  const { registration, tickets } = await getLiveDashboardSummary(campaign.id);

  return NextResponse.json({
    campaignName: campaign.name,
    eventType: campaign.eventType,
    generatedAt: new Date().toISOString(),
    registration,
    tickets,
  });
}
