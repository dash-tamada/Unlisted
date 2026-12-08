import { prisma } from "@/lib/prisma";
import type { Actor } from "@/lib/permissions";
import { EVENTS_ONLY } from "@/lib/activity-scope";

// Shared "list events for this actor" query, extracted from GET /api/campaigns
// so the admin Events page can fetch it on the server (no client waterfall)
// while the API route stays for the On Ground Activities list and any refetch
// after a mutation. Dates are ISO strings so the shape is byte-identical to the
// JSON the route returns.
export type CampaignListRow = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type: "QUIZ" | "SPIN_WHEEL" | null;
  competitionEnabled: boolean;
  otpVerificationRequired: boolean;
  createdAt: string;
  goLiveAt: string | null;
  organizationId: string | null;
  organizationName: string | null;
  approvalStatus: string;
  approvalRemarks: string | null;
  submittedAt: string | null;
  salesPaused: boolean;
  venue: string | null;
  city: string | null;
  startDate: string | null;
  participantCount: number;
  questionCount: number;
};

export async function listCampaignsForActor(
  actor: Actor,
  params: { q?: string | null; status?: string | null; approvalStatus?: string | null; organizationId?: string | null } = {}
): Promise<CampaignListRow[]> {
  // An org actor with no organizationId sees an empty list rather than every
  // campaign. A platform admin may narrow to one partner via organizationId;
  // an org actor's own scope always wins (they can't pass another org's id).
  const orgFilter =
    actor.kind === "staff"
      ? { organizationId: actor.staffUser.organizationId ?? "__none__" }
      : params.organizationId
        ? { organizationId: params.organizationId }
        : {};

  const search = params.q?.trim();

  const campaigns = await prisma.campaign.findMany({
    where: {
      ...orgFilter,
      ...EVENTS_ONLY,
      ...(search ? { name: { contains: search } } : {}),
      ...(params.status === "LIVE" || params.status === "DRAFT" ? { status: params.status } : {}),
      ...(params.approvalStatus ? { approvalStatus: params.approvalStatus } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { participants: true, questions: true } },
      organization: { select: { name: true } },
    },
  });

  return campaigns.map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    status: c.status as "DRAFT" | "LIVE",
    type: c.type as "QUIZ" | "SPIN_WHEEL" | null,
    competitionEnabled: c.competitionEnabled,
    otpVerificationRequired: c.otpVerificationRequired,
    createdAt: c.createdAt.toISOString(),
    goLiveAt: c.goLiveAt ? c.goLiveAt.toISOString() : null,
    organizationId: c.organizationId,
    organizationName: c.organization?.name ?? null,
    approvalStatus: c.approvalStatus,
    approvalRemarks: c.approvalRemarks,
    submittedAt: c.submittedAt ? c.submittedAt.toISOString() : null,
    salesPaused: c.salesPaused,
    venue: c.venue,
    city: c.city,
    startDate: c.startDate ? c.startDate.toISOString() : null,
    participantCount: c._count.participants,
    questionCount: c._count.questions,
  }));
}
