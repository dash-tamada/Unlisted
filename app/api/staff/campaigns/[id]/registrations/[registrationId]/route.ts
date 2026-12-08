import { NextRequest, NextResponse } from "next/server";
import { requireStaffSession, requireStaffAssignment } from "@/lib/staff-auth";
import { registrationDecisionSchema } from "@/lib/validators";
import { decideRegistration } from "@/lib/registration-approval";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; registrationId: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await requireStaffAssignment(staff.id, params.id))) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = registrationDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose whether to approve or reject." }, { status: 400 });
  }

  const result = await decideRegistration(params.registrationId, params.id, parsed.data.action, {
    staffId: staff.id,
    name: staff.name,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  return NextResponse.json({ success: true });
}
