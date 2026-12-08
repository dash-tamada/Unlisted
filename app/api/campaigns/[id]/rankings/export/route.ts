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
  const view = req.nextUrl.searchParams.get("view") || "all";
  const take = view === "top10" ? 10 : view === "top50" ? 50 : undefined;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const attempts = (await prisma.attempt.findMany({
    where: { campaignId: params.id, status: "SUBMITTED" },
    orderBy: [{ score: "desc" }, { submittedAt: "asc" }],
    include: { participant: true },
    ...(take ? { take } : {}),
  })) as AttemptWithParticipant[];

  const headers = ["Rank", "Participant Name", "Mobile Number", "Score", "Submission Time"];
  const rows = attempts.map((a: AttemptWithParticipant, i: number) => [
    i + 1,
    a.participant.fullName,
    a.participant.mobile,
    `${a.score}/${a.totalQuestions}`,
    a.submittedAt ? formatDate(a.submittedAt, "yyyy-MM-dd HH:mm:ss") : "",
  ]);

  const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Rankings", format);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${campaign.code}-rankings-${view}.${extension}"`,
    },
  });
}
