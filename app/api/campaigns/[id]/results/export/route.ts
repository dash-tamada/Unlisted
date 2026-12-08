import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { format as formatDate } from "date-fns";

type AttemptWithParticipant = Awaited<ReturnType<typeof prisma.attempt.findMany>>[number] & {
  participant: { fullName: string; mobile: string };
};

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.EXPORT_DATA);
  if ("error" in auth) return auth.error;

  const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const isWheel = campaign.type === "SPIN_WHEEL";

  const attempts = (await prisma.attempt.findMany({
    where: { campaignId: params.id, status: "SUBMITTED" },
    orderBy: isWheel ? [{ submittedAt: "asc" }] : [{ score: "desc" }, { submittedAt: "asc" }],
    include: { participant: true },
  })) as AttemptWithParticipant[];

  const headers = isWheel
    ? ["Participant Name", "Mobile Number", "Campaign Name", "Reward Won", "Submission Date", "Submission Time"]
    : [
        "Participant Name",
        "Mobile Number",
        "Campaign Name",
        "Quiz Score",
        "Correct Answers",
        "Incorrect Answers",
        "Percentage",
        "Submission Date",
        "Submission Time",
      ];

  const rows = attempts.map((a: AttemptWithParticipant) =>
    isWheel
      ? [
          a.participant.fullName,
          a.participant.mobile,
          campaign.name,
          a.rewardWon || "",
          a.submittedAt ? formatDate(a.submittedAt, "yyyy-MM-dd") : "",
          a.submittedAt ? formatDate(a.submittedAt, "HH:mm:ss") : "",
        ]
      : [
          a.participant.fullName,
          a.participant.mobile,
          campaign.name,
          `${a.score}/${a.totalQuestions}`,
          a.correctCount,
          a.incorrectCount,
          `${a.percentage.toFixed(1)}%`,
          a.submittedAt ? formatDate(a.submittedAt, "yyyy-MM-dd") : "",
          a.submittedAt ? formatDate(a.submittedAt, "HH:mm:ss") : "",
        ]
  );

  const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Results", format);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${campaign.code}-results.${extension}"`,
    },
  });
}
