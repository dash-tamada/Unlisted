import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { attemptCookieName } from "@/lib/public-attempt";
import { rateLimitByIp } from "@/lib/rate-limit";

type AnswerMap = Record<string, "A" | "B" | "C" | "D">;

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "campaign-submit", 20, 60);
  if (limited) return limited;

  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  }

  const attemptId = req.cookies.get(attemptCookieName(campaign.code))?.value;
  if (!attemptId) {
    return NextResponse.json({ error: "Please register before submitting the quiz." }, { status: 401 });
  }

  const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.campaignId !== campaign.id) {
    return NextResponse.json({ error: "Registration not found." }, { status: 401 });
  }

  // Prevent reattempts / multiple submissions — idempotent response if already submitted.
  if (attempt.status === "SUBMITTED") {
    return NextResponse.json({
      result: {
        score: attempt.score,
        totalQuestions: attempt.totalQuestions,
        correctCount: attempt.correctCount,
        incorrectCount: attempt.incorrectCount,
        percentage: attempt.percentage,
      },
    });
  }

  const body = await req.json().catch(() => null);
  const answers: AnswerMap = body?.answers && typeof body.answers === "object" ? body.answers : {};

  const questions = await prisma.question.findMany({ where: { campaignId: campaign.id } });

  let correctCount = 0;
  for (const q of questions) {
    const selected = answers[q.id];
    if (selected && selected === q.correct) correctCount++;
  }
  const total = questions.length;
  const incorrectCount = total - correctCount;
  const percentage = total > 0 ? Math.round((correctCount / total) * 1000) / 10 : 0;

  const updated = await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      status: "SUBMITTED",
      correctCount,
      incorrectCount,
      score: correctCount,
      percentage,
      answers: JSON.stringify(answers),
      submittedAt: new Date(),
    },
  });

  return NextResponse.json({
    result: {
      score: updated.score,
      totalQuestions: updated.totalQuestions,
      correctCount: updated.correctCount,
      incorrectCount: updated.incorrectCount,
      percentage: updated.percentage,
    },
  });
}
