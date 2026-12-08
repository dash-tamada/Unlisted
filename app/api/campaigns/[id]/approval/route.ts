import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { APPROVAL_STATUSES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

/** Super Admin's Approve / Reject / Request Changes action on a submitted
 *  event (spec sections 10-12). Platform-admin only — requirePlatformAdminSession()
 *  (unlike the plain requireAdminSession()) explicitly rejects an Event
 *  Partner/Partner Admin session, so a partner can never approve their own
 *  submission just because they can reach /admin at all. Approving here
 *  does NOT make the event live (spec section 10) — it only unblocks the
 *  partner's own "Go Live" action, which golive/route.ts separately checks
 *  approvalStatus for. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const action = body?.action;
  const remarks = typeof body?.remarks === "string" ? body.remarks.trim() : "";

  if (!["APPROVE", "REJECT", "REQUEST_CHANGES"].includes(action)) {
    return NextResponse.json({ error: "Invalid action. Must be APPROVE, REJECT, or REQUEST_CHANGES." }, { status: 400 });
  }
  if ((action === "REJECT" || action === "REQUEST_CHANGES") && !remarks) {
    return NextResponse.json(
      { error: action === "REJECT" ? "A reason is required to reject an event." : "Remarks are required when requesting changes." },
      { status: 400 }
    );
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  if (!campaign.organizationId) {
    return NextResponse.json({ error: "This event has no owning partner and doesn't go through approval." }, { status: 400 });
  }
  if (
    campaign.approvalStatus !== APPROVAL_STATUSES.PENDING_APPROVAL &&
    campaign.approvalStatus !== APPROVAL_STATUSES.PENDING_REAPPROVAL
  ) {
    return NextResponse.json(
      { error: "This event isn't currently pending approval.", approvalStatus: campaign.approvalStatus },
      { status: 400 }
    );
  }

  const nextStatus =
    action === "APPROVE"
      ? APPROVAL_STATUSES.APPROVED
      : action === "REJECT"
        ? APPROVAL_STATUSES.REJECTED
        : APPROVAL_STATUSES.CHANGES_REQUESTED;

  const actor = { kind: "platform-admin" as const, id: admin.user.id, name: admin.user.name };

  const updated = await prisma.campaign.update({
    where: { id: params.id },
    data: {
      approvalStatus: nextStatus,
      reviewedAt: new Date(),
      reviewedByName: admin.user.name || admin.user.email || "Super Admin",
      approvalRemarks: remarks || null,
    },
  });

  await writeAuditLog({
    actor,
    action: action === "APPROVE" ? "EVENT_APPROVED" : action === "REJECT" ? "EVENT_REJECTED" : "EVENT_CHANGES_REQUESTED",
    entityType: "Campaign",
    entityId: updated.id,
    campaignId: updated.id,
    before: { approvalStatus: campaign.approvalStatus },
    after: { approvalStatus: nextStatus, remarks: remarks || undefined },
  });

  const message =
    action === "APPROVE"
      ? "Event approved. The partner can now make it live."
      : action === "REJECT"
        ? "Event rejected."
        : "Changes requested. The partner has been notified.";

  return NextResponse.json({ campaign: updated, message });
}
