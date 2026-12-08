import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// No dynamic segments/cookies here, so Next.js 14 would otherwise cache
// this at build/first-request — force-dynamic keeps it in sync with
// whatever an admin last saved in Settings > Social Links.
export const dynamic = "force-dynamic";

/** Public read of the footer's social/website links. No auth — this is
 *  shown to every visitor. Returns nulls (not an error) if nothing has
 *  been configured yet, so the footer can simply hide those icons. */
export async function GET() {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "singleton" } });

  return NextResponse.json({
    facebookUrl: settings?.facebookUrl || null,
    twitterUrl: settings?.twitterUrl || null,
    instagramUrl: settings?.instagramUrl || null,
    youtubeUrl: settings?.youtubeUrl || null,
    linkedinUrl: settings?.linkedinUrl || null,
    websiteUrl: settings?.websiteUrl || null,
  });
}
