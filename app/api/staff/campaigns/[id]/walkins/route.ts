import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession, requireStaffAssignment } from "@/lib/staff-auth";
import { walkInSchema } from "@/lib/validators";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await requireStaffAssignment(staff.id, params.id))) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    select: { walkInCustomFields: true },
  });

  const walkIns = await prisma.walkIn.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ walkIns, walkInCustomFields: campaign?.walkInCustomFields || [] });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await requireStaffAssignment(staff.id, params.id))) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  if (!campaign.walkInEnabled) {
    return NextResponse.json({ error: "Walk-in data collection isn't enabled for this campaign." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = walkInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const walkIn = await prisma.walkIn.create({
    data: {
      campaignId: params.id,
      fullName: parsed.data.fullName,
      mobile: `+91${parsed.data.mobile}`,
      notes: parsed.data.notes || null,
      customFields: parsed.data.customFields && Object.keys(parsed.data.customFields).length ? parsed.data.customFields : undefined,
      collectedByStaffId: staff.id,
      collectedByName: staff.name,
    },
  });

  return NextResponse.json({ walkIn }, { status: 201 });
}
