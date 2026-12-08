import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

// Manages which StaffUsers can use the Walk-in Desk / QR Scanner tools for
// this specific campaign. Assignment is independent of whether the
// walkInEnabled/eventRegistrationEnabled toggles are on — a staff member
// only actually sees a tool at /staff once both the assignment exists and
// the relevant feature is enabled.

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TEAM);
  if ("error" in auth) return auth.error;

  const [assigned, allStaff] = await Promise.all([
    prisma.staffAssignment.findMany({
      where: { campaignId: params.id },
      include: { staff: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.staffUser.findMany({ where: { role: { in: ["STAFF", "PARTNER"] } }, orderBy: { name: "asc" } }),
  ]);

  return NextResponse.json({
    assigned: assigned.map((a) => ({ id: a.staff.id, name: a.staff.name, mobile: a.staff.mobile })),
    allStaff: allStaff.map((s) => ({ id: s.id, name: s.name, mobile: s.mobile })),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TEAM);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const staffId = typeof body.staffId === "string" ? body.staffId : null;
  if (!staffId) return NextResponse.json({ error: "staffId is required" }, { status: 400 });

  const [campaign, staff] = await Promise.all([
    prisma.campaign.findUnique({ where: { id: params.id } }),
    prisma.staffUser.findUnique({ where: { id: staffId } }),
  ]);
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  if (!staff) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

  await prisma.staffAssignment.upsert({
    where: { staffId_campaignId: { staffId, campaignId: params.id } },
    create: { staffId, campaignId: params.id },
    update: {},
  });

  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TEAM);
  if ("error" in auth) return auth.error;

  const staffId = req.nextUrl.searchParams.get("staffId");
  if (!staffId) return NextResponse.json({ error: "staffId is required" }, { status: 400 });

  await prisma.staffAssignment.deleteMany({ where: { staffId, campaignId: params.id } });
  return NextResponse.json({ success: true });
}
