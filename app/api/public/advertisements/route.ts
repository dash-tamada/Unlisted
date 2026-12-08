import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADVERTISEMENT_PLACEMENTS } from "@/lib/validators";
import { prismaErrorResponse } from "@/lib/prisma-error";

// This route has a dynamic input (the placement query param) but no
// dynamic segments and no cookies/headers usage, so Next.js 14 would
// otherwise statically cache it at build/first-request and keep serving
// that snapshot — newly added or toggled ads from the admin panel would
// never appear until a redeploy. force-dynamic re-queries the database on
// every request.
export const dynamic = "force-dynamic";

/** Active ads for a given storefront banner slot, in display order. No
 *  auth — this is public. Returns an empty array (not an error) when
 *  nothing is active for that slot, so the homepage can simply render
 *  nothing. Defaults to "TOP" (the header carousel) when no placement is
 *  given, for backwards compatibility. */
export async function GET(req: NextRequest) {
  const placementParam = req.nextUrl.searchParams.get("placement");
  const placement = ADVERTISEMENT_PLACEMENTS.includes(placementParam as (typeof ADVERTISEMENT_PLACEMENTS)[number])
    ? (placementParam as (typeof ADVERTISEMENT_PLACEMENTS)[number])
    : "TOP";

  try {
    const advertisements = await prisma.advertisement.findMany({
      where: { active: true, placement },
      orderBy: { order: "asc" },
      select: { id: true, imageUrl: true, mobileImageUrl: true, linkUrl: true },
    });
    return NextResponse.json({ advertisements });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load advertisements.", { exposeDetail: false });
  }
}
