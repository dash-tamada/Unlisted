import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession, requireStaffAssignment } from "@/lib/staff-auth";
import { checkinSchema } from "@/lib/validators";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, type Actor } from "@/lib/permissions";

/**
 * Gift Counter — marks a spin-wheel prize as handed over. Kept separate from
 * the ticket/registration check-in route on purpose: this is a different job
 * done by a different person at a different table, and a code scanned here
 * should never silently admit someone through a gate (or the reverse).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const actor: Actor = { kind: "staff", staffUser: staff };

  // Same two access paths as the check-in route: the classic per-campaign
  // StaffAssignment (what the wheel's own "Gift Counter staff" picker
  // creates), or, for org-model accounts that never get an assignment row,
  // a check-in capability plus their organization owning this campaign.
  const legacyAssigned = await requireStaffAssignment(staff.id, params.id);
  const orgAllowed =
    !legacyAssigned &&
    (hasCapability(actor, CAPABILITIES.SCAN_TICKETS) || hasCapability(actor, CAPABILITIES.MANAGE_CHECKIN)) &&
    (await requireOrganizationAccess(actor, params.id));
  if (!legacyAssigned && !orgAllowed) {
    return NextResponse.json({ error: "You're not assigned to this campaign." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter or scan a valid code." }, { status: 400 });
  }
  const code = parsed.data.code.trim().toUpperCase();

  const claim = await prisma.rewardClaim.findUnique({
    where: { uniqueCode: code },
    include: { attempt: { include: { participant: true } } },
  });
  if (!claim || claim.campaignId !== params.id) {
    return NextResponse.json(
      { error: "That code doesn't match a prize for this event.", status: "INVALID" },
      { status: 404 }
    );
  }

  const winner = {
    fullName: claim.attempt.participant.fullName,
    mobile: claim.attempt.participant.mobile,
    reward: claim.rewardLabel,
  };

  if (claim.status === "REDEEMED") {
    return NextResponse.json(
      {
        error: "This prize has already been collected.",
        status: "ALREADY_USED",
        claim: { ...winner, redeemedAt: claim.redeemedAt, redeemedByName: claim.redeemedByName },
      },
      { status: 409 }
    );
  }

  // Conditional update rather than a read-then-write: only flips ISSUED ->
  // REDEEMED if it is still ISSUED at the moment of the write, so two staff
  // scanning the same screen at once can't both be told to hand a prize over.
  const result = await prisma.rewardClaim.updateMany({
    where: { id: claim.id, status: "ISSUED" },
    data: {
      status: "REDEEMED",
      redeemedAt: new Date(),
      redeemedByStaffId: staff.id,
      redeemedByName: staff.name,
    },
  });

  if (result.count === 0) {
    return NextResponse.json(
      { error: "This prize has already been collected.", status: "ALREADY_USED", claim: winner },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true, status: "REDEEMED", claim: winner });
}
