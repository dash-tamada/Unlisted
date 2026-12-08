import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { attemptCookieName } from "@/lib/public-attempt";

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const attemptId = req.cookies.get(attemptCookieName(campaign.code))?.value;
  if (!attemptId) {
    return NextResponse.json({ error: "Please register before starting the quiz." }, { status: 401 });
  }

  // Fetched in parallel — the questions aren't needed if the attempt turns
  // out to already be submitted, but the extra round trip is far cheaper
  // than the latency of a second sequential DB call, and this route is on
  // the hot path every participant hits when the quiz loads.
  const [attempt, questions] = await Promise.all([
    prisma.attempt.findUnique({ where: { id: attemptId } }),
    prisma.question.findMany({
      where: { campaignId: campaign.id },
      orderBy: { order: "asc" },
      select: { id: true, order: true, text: true, optionA: true, optionB: true, optionC: true, optionD: true },
    }),
  ]);

  if (!attempt || attempt.campaignId !== campaign.id) {
    return NextResponse.json({ error: "We could not find your registration for this campaign." }, { status: 401 });
  }

  if (attempt.status === "SUBMITTED") {
    return NextResponse.json({ submitted: true, attemptId: attempt.id });
  }

  return NextResponse.json({
    submitted: false,
    attemptId: attempt.id,
    questions,
    background: {
      mediaUrl: campaign.landingMediaUrl,
      mediaType: campaign.landingMediaType,
    },
  });
}
