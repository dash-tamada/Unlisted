import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession, requireStaffAssignment } from "@/lib/staff-auth";
import { hasCapability, CAPABILITIES } from "@/lib/permissions";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await requireStaffAssignment(staff.id, params.id))) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }
  // GO-17: assignment alone is not enough — this returns every attendee's
  // contact details, so it needs VIEW_ATTENDEES. A GATE_STAFF account
  // assigned only for scanning must not be able to list the attendee roster.
  if (!hasCapability({ kind: "staff", staffUser: staff }, CAPABILITIES.VIEW_ATTENDEES)) {
    return NextResponse.json({ error: "You don't have permission to view attendees." }, { status: 403 });
  }

  const registrations = await prisma.eventRegistration.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ registrations });
}
