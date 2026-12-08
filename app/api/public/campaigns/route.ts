import { NextResponse } from "next/server";
import { getStorefrontCampaigns } from "@/lib/public-campaigns";

// This route has no dynamic segments and doesn't read cookies/headers, so
// without this Next.js 14 can statically render + cache it at build time
// (or on first request) and keep serving that same snapshot forever — new
// campaigns going live/ending would never show up without a redeploy.
// force-dynamic makes every request re-query the database.
export const dynamic = "force-dynamic";

// JSON API for the storefront feed — see lib/public-campaigns.ts for the
// actual query/bucketing logic, which the homepage Server Component also
// calls directly (no HTTP round trip) so this route isn't the only
// consumer anymore, just the one any external/future client would use.
export async function GET() {
  const { live, upcoming, past, locations } = await getStorefrontCampaigns();

  return NextResponse.json({
    // "featured" kept as an alias of "live" for backwards compatibility with
    // any older client still reading that key.
    featured: live,
    live,
    upcoming,
    past,
    locations,
  });
}
