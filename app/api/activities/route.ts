import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateUniqueCampaignCode } from "@/lib/slug";
import { campaignNameSchema } from "@/lib/validators";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { ACTIVITIES_ONLY } from "@/lib/activity-scope";
import { DEFAULT_ACTIVITY_CATEGORY, isActivityCategory } from "@/lib/activity-categories";

// On Ground Activities — the Quiz / Spin the Wheel experiences an admin has
// deliberately set up, NOT a listing of every event. Two kinds appear here
// and nothing else does:
//   1. an event whose activity was switched on (competitionEnabled), added
//      from "Add to Event" — the row still is, and stays, a normal event;
//   2. a standalone activity (standaloneActivity) that belongs to no event.
// Both are Campaign rows, so questions/participants/wheel/results and the
// public play flow at /campaign/<code> work identically for either — see
// the standaloneActivity comment in prisma/schema.prisma.
//
// Same dual-path auth as /api/campaigns: a platform admin sees every
// activity, an org actor only their own organization's.

export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const search = req.nextUrl.searchParams.get("q")?.trim();
  // Optional narrowing to one tab. Left off, every category comes back and
  // the page groups them itself — which is what the list does, so the tab
  // counts stay correct without a request per tab.
  const category = req.nextUrl.searchParams.get("category");
  const orgFilter =
    actor.kind === "staff" ? { organizationId: actor.staffUser.organizationId ?? "__none__" } : {};

  try {
    const activities = await prisma.campaign.findMany({
      where: {
        ...orgFilter,
        ...ACTIVITIES_ONLY,
        ...(isActivityCategory(category) ? { activityCategory: category } : {}),
        ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}),
      },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { participants: true, questions: true } } },
    });

    return NextResponse.json({
      activities: activities.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        status: c.status,
        type: c.type,
        competitionEnabled: c.competitionEnabled,
        standaloneActivity: c.standaloneActivity,
        activityCategory: c.activityCategory,
        activityEnabled: c.activityEnabled,
        venue: c.venue,
        city: c.city,
        participantCount: c._count.participants,
        questionCount: c._count.questions,
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load on ground activities.");
  }
}

// Create a standalone activity — one that isn't tied to any event. It is
// born with the activity already switched on (that's the entire point of
// the row) and standaloneActivity set, which is what keeps it out of the
// Events list, the dashboard event counts and the public storefront.
export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let organizationId: string | null = null;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to create activities." }, { status: 403 });
    }
    if (!actor.staffUser.organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    organizationId = actor.staffUser.organizationId;
  }

  const body = await req.json().catch(() => null);
  const parsed = campaignNameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const category = isActivityCategory(body?.category) ? body.category : DEFAULT_ACTIVITY_CATEGORY;

  try {
    const code = await generateUniqueCampaignCode();
    const activity = await prisma.campaign.create({
      data: {
        name: parsed.data.name,
        code,
        status: "DRAFT",
        organizationId,
        standaloneActivity: true,
        activityEnabled: true,
        activityCategory: category,
        // Competition's own switch — meaningless for any other category, so
        // it is only turned on when that is what is being created.
        competitionEnabled: category === "COMPETITION",
        venue: typeof body?.venue === "string" ? body.venue.trim() || null : undefined,
        city: typeof body?.city === "string" ? body.city.trim() || null : undefined,
      },
    });
    return NextResponse.json({ activity }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not create this activity.");
  }
}
