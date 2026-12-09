import { StorefrontHome } from "@/components/public/StorefrontHome";
import { BrandSplash } from "@/components/public/BrandSplash";
import { getStorefrontCampaigns } from "@/lib/public-campaigns";
import { getActiveAds, getSocialLinks } from "@/lib/storefront-chrome";

// No dynamic segments and no cookies/headers usage, so Next.js 14 would
// otherwise be able to statically render this page at build time and keep
// serving that snapshot — new campaigns going live/ending would never show
// up without a redeploy. force-dynamic re-queries the database on every
// request, same reasoning as the /api/public/campaigns route this used to
// call over HTTP.
export const dynamic = "force-dynamic";

// Fetches the storefront feed server-side and renders it directly — no
// client-side fetch, so no "Loading events…" flash on first paint. Search
// filtering still happens client-side (see StorefrontHome) against this
// already-loaded data.
export default async function RootPage() {
  // Fetch the event feed AND the storefront chrome (ad banners + footer social
  // links) in parallel on the server, so all of it is in the initial HTML —
  // the ad slots and footer no longer fire their own client requests on mount.
  const [{ live, upcoming, past, locations }, topAds, afterBrowseAds, social] = await Promise.all([
    getStorefrontCampaigns(),
    getActiveAds("TOP"),
    getActiveAds("AFTER_BROWSE_VIBE"),
    getSocialLinks(),
  ]);

  return (
    // Light is the :root default, so no data-theme attribute here. The dark
    // palette stays defined in app/globals.css and any subtree can still opt
    // into it with data-theme="dark" — keeping the mechanism costs nothing
    // and is what makes a future dark mode a one-attribute change rather
    // than a rewrite.
    <div className="storefront-ground relative min-h-dvh font-sans text-on-background antialiased">
      {/* Rendered before the page content and present in the server HTML,
          so the splash is what paints first rather than dropping in on top
          of an already-visible homepage. */}
      <BrandSplash />
      <StorefrontHome
        live={live}
        upcoming={upcoming}
        past={past}
        locations={locations}
        topAds={topAds}
        afterBrowseAds={afterBrowseAds}
        social={social}
      />
    </div>
  );
}
