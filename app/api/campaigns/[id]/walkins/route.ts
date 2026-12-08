import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const walkIns = await prisma.walkIn.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ walkIns });
}
