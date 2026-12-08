import { NextRequest, NextResponse } from "next/server";
import { resolveActor, hasCapability, CAPABILITIES } from "@/lib/permissions";
import { getPartnerDashboardStats, getPlatformDashboardStats } from "@/lib/dashboard-stats";

// Thin wrapper over lib/dashboard-stats.ts. The dashboard page now fetches
// these on the server (no client waterfall); this route stays for any other
// caller and for parity.
export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (actor.kind === "staff") {
    if (!actor.staffUser.organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    return NextResponse.json(await getPartnerDashboardStats(actor.staffUser.organizationId, hasCapability(actor, CAPABILITIES.VIEW_ANALYTICS)));
  }

  return NextResponse.json(await getPlatformDashboardStats());
}
