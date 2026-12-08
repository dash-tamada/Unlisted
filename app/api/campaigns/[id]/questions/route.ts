import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { parseQuestionnaireWorkbook } from "@/lib/excel";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const questions = await prisma.question.findMany({
    where: { campaignId: params.id },
    orderBy: { order: "asc" },
  });
  return NextResponse.json({ questions });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const allowedExt = [".xlsx", ".csv", ".xls"];
  const lowerName = file.name.toLowerCase();
  if (!allowedExt.some((ext) => lowerName.endsWith(ext))) {
    return NextResponse.json({ error: "File must be .xlsx or .csv" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = parseQuestionnaireWorkbook(buffer, file.name);

  if (!result.success) {
    return NextResponse.json({ error: "Validation failed", details: result.errors }, { status: 422 });
  }

  // Replace any existing question set with the newly uploaded one, scoped to this campaign only.
  await prisma.$transaction([
    prisma.question.deleteMany({ where: { campaignId: params.id } }),
    prisma.question.createMany({
      data: result.questions.map((q) => ({
        campaignId: params.id,
        order: q.order,
        text: q.text,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        correct: q.correct,
      })),
    }),
  ]);

  return NextResponse.json({ success: true, count: result.questions.length });
}
