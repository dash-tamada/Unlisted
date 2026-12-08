import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import {
  COMPETITION_CREATED_BY,
  buildCompetitionsWhere,
  campaignSourceSelect,
  deriveEventSource,
  eventSourceLabel,
  parsePagination,
} from "@/lib/master-data";

/**
 * Super Admin "Master Data" -> Competitions — every quiz/spin-wheel entry
 * (Attempt) across every event, Super-Admin-owned and Event-Partner-owned
 * alike. Same requirePlatformAdminSession() guard as the Bookings tab
 * (app/api/admin/master-data/bookings/route.ts) for the same reason.
 *
 * Attempt has no direct Campaign relation — only Participant does — so this
 * queries through `participant.campaign` rather than `campaign` directly
 * (see buildCompetitionsWhere's own comment in lib/master-data.ts).
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildCompetitionsWhere(searchParams);
  const { page, pageSize, skip, take } = parsePagination(searchParams);

  const [attempts, total, submittedCount] = await Promise.all([
    prisma.attempt.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip,
      take,
      include: {
        participant: { include: { campaign: { select: campaignSourceSelect() } } },
      },
    }),
    prisma.attempt.count({ where }),
    prisma.attempt.count({ where: { ...where, status: "SUBMITTED" } }),
  ]);

  return NextResponse.json({
    competitions: attempts.map((a) => {
      const campaign = a.participant.campaign;
      const source = deriveEventSource(campaign);
      return {
        id: a.id,
        eventId: campaign.id,
        eventName: campaign.name,
        eventCode: campaign.code,
        eventSource: source,
        eventSourceLabel: eventSourceLabel(source),
        competitionType: campaign.type,
        participantName: a.participant.fullName,
        participantMobile: a.participant.mobile,
        status: a.status,
        score: a.score,
        percentage: a.percentage,
        correctCount: a.correctCount,
        incorrectCount: a.incorrectCount,
        totalQuestions: a.totalQuestions,
        rewardWon: a.rewardWon,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        createdBy: COMPETITION_CREATED_BY,
      };
    }),
    total,
    submittedCount,
    page,
    pageSize,
  });
}
