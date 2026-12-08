import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/require-admin";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { registrationDecisionSchema } from "@/lib/validators";
import { decideRegistration } from "@/lib/registration-approval";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; registrationId: string } }) {
  // Tenant boundary first (GO-01): approve/reject only within your own org's
  // event. The session below is used only to label who made the decision.
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = registrationDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose whether to approve or reject." }, { status: 400 });
  }

  const result = await decideRegistration(params.registrationId, params.id, parsed.data.action, {
    name: session.user.name || "Admin",
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  return NextResponse.json({ success: true });
}
