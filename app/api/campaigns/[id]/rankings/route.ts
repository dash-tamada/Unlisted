import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

type AttemptWithParticipant = Awaited<ReturnType<typeof prisma.attempt.findMany>>[number] & {
  participant: { fullName: string; mobile: string };
};

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const view = req.nextUrl.searchParams.get("view") || "top10"; // top10 | top50 | all
  const take = view === "top10" ? 10 : view === "top50" ? 50 : undefined;

  const attempts = (await prisma.attempt.findMany({
    where: { campaignId: params.id, status: "SUBMITTED" },
    orderBy: [{ score: "desc" }, { submittedAt: "asc" }],
    include: { participant: true },
    ...(take ? { take } : {}),
  })) as AttemptWithParticipant[];

  const rankings = attempts.map((a: AttemptWithParticipant, i: number) => ({
    rank: i + 1,
    participantName: a.participant.fullName,
    mobile: a.participant.mobile,
    score: a.score,
    totalQuestions: a.totalQuestions,
    percentage: a.percentage,
    submittedAt: a.submittedAt,
  }));

  return NextResponse.json({ rankings });
}
