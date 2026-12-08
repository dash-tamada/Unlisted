import { resolveActorFromCookies, hasCapability, CAPABILITIES } from "@/lib/permissions";
import {
  getPartnerDashboardStats,
  getPlatformDashboardStats,
  type PlatformStats,
  type PartnerStats,
} from "@/lib/dashboard-stats";
import { DashboardClient } from "./DashboardClient";

// Server Component: the dashboard stats are fetched here during SSR and shipped
// in the initial HTML, instead of the page mounting empty and then fetching
// /api/dashboard/stats on the client (the render-then-fetch waterfall that made
// the dashboard data appear ~900ms after navigation). The /admin shell layout
// already guards the session; resolveActorFromCookies mirrors the API route's
// actor logic so platform-admin vs org-partner scoping is identical.
export default async function DashboardPage() {
  const actor = await resolveActorFromCookies();

  let stats: PlatformStats | PartnerStats | null = null;
  if (actor) {
    if (actor.kind === "staff") {
      stats = actor.staffUser.organizationId
        ? await getPartnerDashboardStats(actor.staffUser.organizationId, hasCapability(actor, CAPABILITIES.VIEW_ANALYTICS))
        : null;
    } else {
      stats = await getPlatformDashboardStats();
    }
  }

  return <DashboardClient stats={stats} />;
}
