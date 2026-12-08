import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

// Deletes a single participant's result. We delete the Participant record
// (not just the Attempt) so the Attempt is removed via cascade and the
// mobile number/name is freed up to register again — matters most for
// clearing out test submissions during setup.
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; attemptId: string } }
) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const attempt = await prisma.attempt.findUnique({ where: { id: params.attemptId } });
  if (!attempt || attempt.campaignId !== params.id) {
    return NextResponse.json({ error: "Result not found" }, { status: 404 });
  }

  await prisma.participant.delete({ where: { id: attempt.participantId } });

  return NextResponse.json({ success: true });
}
