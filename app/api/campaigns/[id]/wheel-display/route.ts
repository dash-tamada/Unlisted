import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

/** Wheel Setup's "Open Display Screen" management panel — list/create
 *  WheelDisplaySession rows for a campaign. Same authorizeCampaignAction()
 *  guard as every other campaign-scoped admin/partner route (Super Admin:
 *  any campaign; Event Partner: only their own, via requireOrganizationAccess
 *  inside that helper) — no new capability needed, this is ordinary event
 *  management (spec section 44). */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const sessions = await prisma.wheelDisplaySession.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ sessions });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { type: true } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  if (campaign.type !== "SPIN_WHEEL") {
    return NextResponse.json({ error: "External Screen mode is only available for Spin Wheel campaigns." }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) || null : null;

  const session = await prisma.wheelDisplaySession.create({
    data: { campaignId: params.id, label },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "WHEEL_DISPLAY_SESSION_CREATED",
    entityType: "WheelDisplaySession",
    entityId: session.id,
    campaignId: params.id,
    before: null,
    after: { label: session.label },
  });

  return NextResponse.json({ session });
}
