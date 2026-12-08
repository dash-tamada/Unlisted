import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateUniqueCampaignCode } from "@/lib/slug";
import { campaignNameSchema } from "@/lib/validators";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { parseISTDateTimeLocal } from "@/lib/ist-time";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { listCampaignsForActor } from "@/lib/campaign-list";
import { ensureFotoowlGallery } from "@/lib/fotoowl-sync";
import { hasSameRequestOrigin } from "@/lib/request-origin";

export const maxDuration = 60;

// Both handlers below accept EITHER a platform admin (requireAdminSession's
// nextauth/customer paths, or a StaffUser role ADMIN) OR an org-scoped actor
// (EVENT_PARTNER/PARTNER_ADMIN/STAFF-with-MANAGE_EVENTS/GATE_STAFF via
// resolveActor) — same dual-path pattern as the gates/ticket-types/staff-users
// routes. A platform admin still sees/creates across every campaign,
// unchanged from before this feature existed; an org actor sees/creates only
// within their own organizationId. This is the tenant-isolation boundary the
// whole Event Partner portal depends on (spec section 28) — every other
// campaign-scoped route was already following this pattern before this
// route was updated to match.

export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const campaigns = await listCampaignsForActor(actor, {
      q: req.nextUrl.searchParams.get("q"),
      status: req.nextUrl.searchParams.get("status"),
      approvalStatus: req.nextUrl.searchParams.get("approvalStatus"),
      organizationId: req.nextUrl.searchParams.get("organizationId"),
    });
    return NextResponse.json({ campaigns });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load campaigns.");
  }
}

export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasSameRequestOrigin(req)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });

  let organizationId: string | null = null;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to create events." }, { status: 403 });
    }
    if (!actor.staffUser.organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    // Company setup (spec section 2) must be completed before an Event
    // Partner can create their first event — checked here, server-side,
    // not just by hiding the "Create Event" button.
    const org = await prisma.organization.findUnique({
      where: { id: actor.staffUser.organizationId },
      select: { companySetupCompletedAt: true },
    });
    if (!org?.companySetupCompletedAt) {
      return NextResponse.json(
        { error: "Complete your company profile in Settings before creating an event.", companySetupRequired: true },
        { status: 400 }
      );
    }
    organizationId = actor.staffUser.organizationId;
  }

  const body = await req.json().catch(() => null);
  const parsed = campaignNameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const code = await generateUniqueCampaignCode();

  // Competition (Quiz/Spin Wheel) is opt-in now, not part of creating a
  // campaign — type stays null and competitionEnabled false until an admin
  // turns it on from On Ground Activities and picks one.
  let campaign = await prisma.campaign.create({
    data: {
      name: parsed.data.name,
      code,
      status: "DRAFT",
      fotoowlSyncStatus: "QUEUED",
      organizationId,
      venue: typeof body?.venue === "string" ? body.venue.trim() || null : undefined,
      city: typeof body?.city === "string" ? body.city.trim() || null : undefined,
      eventDescription: typeof body?.eventDescription === "string" ? body.eventDescription.trim() || null : undefined,
      startDate: typeof body?.startDate === "string" && body.startDate ? parseISTDateTimeLocal(body.startDate) : undefined,
      endDate: typeof body?.endDate === "string" && body.endDate ? parseISTDateTimeLocal(body.endDate) : undefined,
    },
  });

  // A name-only wizard draft waits until its start date is saved. Provider
  // failures never undo the local event or encourage a duplicate submission.
  try {
    await ensureFotoowlGallery(campaign.id);
    campaign = (await prisma.campaign.findUnique({ where: { id: campaign.id } })) || campaign;
  } catch { /* The durable queue can resume after a database/network outage. */ }
  return NextResponse.json({ campaign }, { status: 201 });
}
