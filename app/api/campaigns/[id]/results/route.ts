import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

type AttemptWithParticipant = Awaited<ReturnType<typeof prisma.attempt.findMany>>[number] & {
  participant: { fullName: string; mobile: string };
};

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const sp = req.nextUrl.searchParams;
  const search = sp.get("q")?.trim();
  const date = sp.get("date"); // YYYY-MM-DD
  const sort = sp.get("sort") || "latest"; // latest | oldest | highest
  const scoreFilter = sp.get("scoreFilter"); // highest | lowest

  const where = {
    campaignId: params.id,
    status: "SUBMITTED" as const,
    ...(search
      ? {
          participant: {
            OR: [
              { fullName: { contains: search } },
              { mobile: { contains: search } },
            ],
          },
        }
      : {}),
    ...(date
      ? {
          submittedAt: {
            gte: new Date(date),
            lt: new Date(new Date(date).setDate(new Date(date).getDate() + 1)),
          },
        }
      : {}),
  };

  const orderBy =
    sort === "oldest"
      ? [{ submittedAt: "asc" as const }]
      : sort === "highest"
        ? [{ score: "desc" as const }, { submittedAt: "asc" as const }]
        : [{ submittedAt: "desc" as const }];

  let attempts = (await prisma.attempt.findMany({
    where,
    orderBy,
    include: { participant: true },
  })) as AttemptWithParticipant[];

  if (scoreFilter === "highest") {
    const max = Math.max(0, ...attempts.map((a) => a.score));
    attempts = attempts.filter((a) => a.score === max);
  } else if (scoreFilter === "lowest") {
    const min = attempts.length ? Math.min(...attempts.map((a) => a.score)) : 0;
    attempts = attempts.filter((a) => a.score === min);
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });

  return NextResponse.json({
    campaignName: campaign?.name || "",
    campaignType: campaign?.type || "QUIZ",
    results: attempts.map((a) => ({
      id: a.id,
      participantName: a.participant.fullName,
      mobile: a.participant.mobile,
      score: a.score,
      totalQuestions: a.totalQuestions,
      correctCount: a.correctCount,
      incorrectCount: a.incorrectCount,
      percentage: a.percentage,
      rewardWon: a.rewardWon,
      submittedAt: a.submittedAt,
    })),
  });
}

// Clears every participant/result for this campaign — deleting the
// Participant cascades to its Attempt (see schema), so this also frees up
// mobile numbers to register again. Meant for wiping test submissions
// before a campaign actually goes live, not for use on a live campaign
// with real participants.
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const result = await prisma.participant.deleteMany({ where: { campaignId: params.id } });

  return NextResponse.json({ success: true, deletedCount: result.count });
}
