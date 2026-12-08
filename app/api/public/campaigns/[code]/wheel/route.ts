import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { attemptCookieName } from "@/lib/public-attempt";
import { WheelSegmentData } from "@/lib/wheel";

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE" || campaign.type !== "SPIN_WHEEL") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const attemptId = req.cookies.get(attemptCookieName(campaign.code))?.value;
  if (!attemptId) {
    return NextResponse.json({ error: "Please register before spinning." }, { status: 401 });
  }

  const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.campaignId !== campaign.id) {
    return NextResponse.json({ error: "We could not find your registration for this campaign." }, { status: 401 });
  }

  if (attempt.status === "SUBMITTED") {
    return NextResponse.json({ submitted: true, attemptId: attempt.id, rewardWon: attempt.rewardWon });
  }

  const segments = Array.isArray(campaign.wheelSegments) ? (campaign.wheelSegments as unknown as WheelSegmentData[]) : [];
  if (segments.length === 0 || !campaign.wheelImageUrl) {
    return NextResponse.json({ error: "This campaign's wheel has not been configured yet." }, { status: 400 });
  }

  return NextResponse.json({
    submitted: false,
    attemptId: attempt.id,
    wheelImageUrl: campaign.wheelImageUrl,
    // Labels only — odds (weight) stay server-side.
    segments: segments.map((s) => ({ label: s.label })),
  });
}
