import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor } from "@/lib/permissions";
import { EVENTS_ONLY } from "@/lib/activity-scope";

// Search source for "Add to Event" on the On Ground Activities screen —
// real events that don't have an activity switched on yet. Standalone
// activities are excluded (they are not events and can't have one added to
// them), and so is anything already in the activities list, so the picker
// never offers a duplicate. Org-scoped exactly like /api/campaigns.
export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const search = req.nextUrl.searchParams.get("q")?.trim();
  const orgFilter =
    actor.kind === "staff" ? { organizationId: actor.staffUser.organizationId ?? "__none__" } : {};

  try {
    const campaigns = await prisma.campaign.findMany({
      where: {
        ...orgFilter,
        ...EVENTS_ONLY,
        // Already-added activities never reappear in the picker.
        activityEnabled: false,
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" as const } },
                { code: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, name: true, code: true, status: true, venue: true, city: true, startDate: true },
    });

    return NextResponse.json({ campaigns });
  } catch (err) {
    return prismaErrorResponse(err, "Could not search events.");
  }
}
