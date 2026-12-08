import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { normalizeFeedbackFields } from "@/lib/event-feedback";

/** "show responses here" — the admin panel's results table reads from this.
 *  Capped at the 500 most recent; the export route (same auth) has no such
 *  cap for anyone who needs the full set. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const form = await prisma.eventFeedbackForm.findUnique({ where: { campaignId: params.id } });
  if (!form) return NextResponse.json({ fields: [], responses: [] });

  const responses = await prisma.eventFeedbackResponse.findMany({
    where: { formId: form.id },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  return NextResponse.json({ fields: normalizeFeedbackFields(form.fields), responses });
}
