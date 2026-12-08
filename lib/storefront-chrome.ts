import { prisma } from "@/lib/prisma";

// Server-side reads for the storefront "chrome" (ad banners + footer social
// links) so the homepage can render them in its initial HTML instead of each
// component firing its own client fetch on mount. These were a late waterfall
// of 3 requests (2 ad placements + social), ~1s each on a cold start, that left
// the ad slots and footer "loading" for ~1s after the real content was already
// on screen.

export type StorefrontAd = { id: string; imageUrl: string; mobileImageUrl: string | null; linkUrl: string | null };

/** Active ads for one storefront placement, in display order. Empty when none
 *  is configured — the carousel then renders nothing. Mirrors
 *  GET /api/public/advertisements exactly. */
export async function getActiveAds(placement: string): Promise<StorefrontAd[]> {
  return prisma.advertisement.findMany({
    where: { active: true, placement },
    orderBy: { order: "asc" },
    select: { id: true, imageUrl: true, mobileImageUrl: true, linkUrl: true },
  });
}

export type SocialLinks = {
  facebookUrl: string | null;
  twitterUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
};

/** Footer social/website links. Mirrors GET /api/public/settings/social. */
export async function getSocialLinks(): Promise<SocialLinks> {
  const s = await prisma.siteSettings.findUnique({ where: { id: "singleton" } });
  return {
    facebookUrl: s?.facebookUrl || null,
    twitterUrl: s?.twitterUrl || null,
    instagramUrl: s?.instagramUrl || null,
    youtubeUrl: s?.youtubeUrl || null,
    linkedinUrl: s?.linkedinUrl || null,
    websiteUrl: s?.websiteUrl || null,
  };
}
