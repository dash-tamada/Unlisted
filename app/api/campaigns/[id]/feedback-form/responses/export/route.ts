import { NextRequest, NextResponse } from "next/server";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { normalizeFeedbackFields, FeedbackAnswers } from "@/lib/event-feedback";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

  const [campaign, form] = await Promise.all([
    prisma.campaign.findUnique({ where: { id: params.id } }),
    prisma.eventFeedbackForm.findUnique({ where: { campaignId: params.id } }),
  ]);
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!form) return NextResponse.json({ error: "No feedback form for this event." }, { status: 404 });

  const fields = normalizeFeedbackFields(form.fields);
  const responses = await prisma.eventFeedbackResponse.findMany({
    where: { formId: form.id },
    orderBy: { createdAt: "asc" },
  });

  const headers = ["Mobile", "Verified", ...fields.map((f) => f.label || "Untitled"), "Submitted"];
  const rows = responses.map((r) => {
    const answers = (r.answers as FeedbackAnswers) || {};
    return [
      r.mobile,
      r.otpVerified ? "Yes" : "No",
      ...fields.map((f) => {
        const v = answers[f.id];
        return Array.isArray(v) ? v.join(", ") : v || "";
      }),
      formatDate(r.createdAt, "yyyy-MM-dd HH:mm"),
    ];
  });

  const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Feedback", format);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${campaign.code}-feedback.${extension}"`,
    },
  });
}
