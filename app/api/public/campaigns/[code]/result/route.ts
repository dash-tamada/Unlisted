import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { attemptCookieName } from "@/lib/public-attempt";

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });

  const attemptId = req.cookies.get(attemptCookieName(campaign.code))?.value;
  if (!attemptId) return NextResponse.json({ error: "No result found." }, { status: 401 });

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: { rewardClaim: true },
  });
  if (!attempt || attempt.campaignId !== campaign.id || attempt.status !== "SUBMITTED") {
    return NextResponse.json({ error: "No submitted result found." }, { status: 404 });
  }

  return NextResponse.json({
    result: {
      type: campaign.type,
      rewardWon: attempt.rewardWon,
      score: attempt.score,
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.incorrectCount,
      percentage: attempt.percentage,
    },
    // Only present when the winning slice was marked "collected at the
    // counter". Reaching this endpoint at all requires the attempt cookie,
    // which is set only for the browser that registered — so the code isn't
    // exposed to anyone else, and `claim.id` (an unguessable cuid) is the
    // same "the id is the secret" convention the ticket/order QR routes use.
    claim: attempt.rewardClaim
      ? {
          id: attempt.rewardClaim.id,
          code: attempt.rewardClaim.uniqueCode,
          rewardLabel: attempt.rewardClaim.rewardLabel,
          status: attempt.rewardClaim.status,
          redeemedAt: attempt.rewardClaim.redeemedAt,
        }
      : null,
  });
}
