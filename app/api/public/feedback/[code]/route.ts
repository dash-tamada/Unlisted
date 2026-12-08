import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeFeedbackFields } from "@/lib/event-feedback";

// What the public feedback page renders from. Deliberately narrow, same
// rule as app/api/public/forms/[code]/route.ts: field definitions and
// presentation only — never responses, never anything an admin can see.
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    select: { id: true, name: true },
  });
  if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const form = await prisma.eventFeedbackForm.findUnique({ where: { campaignId: campaign.id } });
  if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!form.isOpen) return NextResponse.json({ error: "closed" }, { status: 410 });

  return NextResponse.json({
    form: {
      eventName: campaign.name,
      title: form.title,
      description: form.description,
      otpRequired: form.requireOtp,
      fields: normalizeFeedbackFields(form.fields),
    },
  });
}
