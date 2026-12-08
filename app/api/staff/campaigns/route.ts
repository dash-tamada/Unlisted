import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/staff-auth";

/** Campaigns the signed-in staff member is assigned to, with which tools
 *  (Walk-in Desk / QR Scanner / Gift Counter) are actually usable right now
 *  based on the campaign's own feature toggles. */
export async function GET(req: NextRequest) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const assignments = await prisma.staffAssignment.findMany({
    where: { staffId: staff.id },
    include: {
      campaign: {
        include: { _count: { select: { walkIns: true, eventRegistrations: true, rewardClaims: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    campaigns: assignments.map((a) => ({
      id: a.campaign.id,
      name: a.campaign.name,
      code: a.campaign.code,
      status: a.campaign.status,
      walkInEnabled: a.campaign.walkInEnabled,
      eventRegistrationEnabled: a.campaign.eventRegistrationEnabled,
      // The Gift Counter is only a real job on a live spin-the-wheel
      // competition. It's offered whenever that's true rather than only once
      // a prize has actually been won, so staff can open the scanner and be
      // ready before the first winner walks up.
      giftCounterEnabled: a.campaign.competitionEnabled && a.campaign.type === "SPIN_WHEEL",
      walkInCount: a.campaign._count.walkIns,
      registrationCount: a.campaign._count.eventRegistrations,
      rewardClaimCount: a.campaign._count.rewardClaims,
    })),
  });
}
