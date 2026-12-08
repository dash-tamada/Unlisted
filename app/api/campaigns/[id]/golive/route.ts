import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor, requireOrganizationAccess, CAPABILITIES, hasCapability, APPROVAL_STATUSES } from "@/lib/permissions";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to change this event's live status." }, { status: 403 });
    }
    if (!(await requireOrganizationAccess(actor, params.id))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
  }

  const body = await req.json().catch(() => ({}));
  const goLive = Boolean(body.goLive);

  const campaign = await prisma.campaign.findUnique({
    where: { id: params.id },
    include: { _count: { select: { questions: true } } },
  });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  // Spec section 13: Go Live is gated on Super Admin approval for
  // Event-Partner-owned events. A platform-owned campaign (organizationId
  // null) has no approval concept and behaves exactly as before this
  // feature existed. PENDING_REAPPROVAL still allows Go Live to stay ON —
  // it only ever applies to a campaign that's already LIVE (see the PATCH
  // route's reapproval trigger), and pulling an event off sale on every
  // edit would be more disruptive than the spec's "optionally" language
  // calls for.
  //
  // A standalone On Ground Activity is exempt: it is not an event, so it
  // never enters the approval queue (every event-facing surface filters it
  // out) — gating it on an approval that can never arrive would leave a
  // partner's activity permanently unable to go live.
  if (goLive && campaign.organizationId && !campaign.standaloneActivity) {
    const allowed = campaign.approvalStatus === APPROVAL_STATUSES.APPROVED || campaign.approvalStatus === APPROVAL_STATUSES.PENDING_REAPPROVAL;
    if (!allowed) {
      return NextResponse.json(
        { error: "Super Admin approval is required before this event can go live.", approvalStatus: campaign.approvalStatus },
        { status: 403 }
      );
    }
  }

  if (goLive) {
    const missing: string[] = [];
    if (!campaign.name) missing.push("Campaign Name");

    // Competition (Quiz/Spin Wheel) is an optional add-on — a campaign that
    // never turned it on is just a storefront listing (+ optionally Walk-in
    // Data Collection / Event Registration) and can go live on nothing more
    // than its name, matching Quick Create's minimal flow. These
    // start-screen/landing-screen/questions requirements only make sense
    // once an admin has actually opted into Competition.
    if (campaign.competitionEnabled) {
      if (!campaign.startMediaUrl) missing.push("Starting Screen");
      if (!campaign.landingMediaUrl) missing.push("Static Landing Screen");
      if (campaign.type === "SPIN_WHEEL") {
        const segments = Array.isArray(campaign.wheelSegments) ? campaign.wheelSegments : [];
        if (!campaign.wheelImageUrl) missing.push("Wheel Image");
        if (segments.length === 0) missing.push("Wheel Rewards");
      } else if (campaign.type === "QUIZ" && campaign._count.questions === 0) {
        missing.push("Quiz Questionnaire");
      } else if (!campaign.type) {
        missing.push("Competition Type (Quiz or Spin Wheel)");
      }
    }

    if (missing.length) {
      return NextResponse.json(
        { error: `Cannot go live. Missing required setup: ${missing.join(", ")}.` },
        { status: 400 }
      );
    }
  }

  const updated = await prisma.campaign.update({
    where: { id: params.id },
    data: {
      status: goLive ? "LIVE" : "DRAFT",
      goLiveAt: goLive ? new Date() : campaign.goLiveAt,
    },
  });

  return NextResponse.json({ campaign: updated });
}
