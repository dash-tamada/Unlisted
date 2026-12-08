import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

// Removes a staff member from THIS gate only — never deletes the StaffUser
// account itself (they may be assigned to other gates, or the account
// should just stay around unassigned). Deleting the account entirely is a
// separate, more destructive action left to the Users page.

async function authorize(req: NextRequest, campaignId: string) {
  const actor = await resolveActor(req);
  if (!actor) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_GATES)) {
      return { error: NextResponse.json({ error: "You don't have permission to manage gates." }, { status: 403 }) } as const;
    }
    if (!(await requireOrganizationAccess(actor, campaignId))) {
      return { error: NextResponse.json({ error: "You don't have access to that event." }, { status: 403 }) } as const;
    }
  }
  return { actor } as const;
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; gateId: string; staffId: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gate = await prisma.gate.findUnique({ where: { id: params.gateId } });
  if (!gate || gate.campaignId !== params.id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  const assignment = await prisma.staffGateAssignment.findUnique({
    where: { staffId_gateId: { staffId: params.staffId, gateId: params.gateId } },
    include: { staff: { select: { name: true } } },
  });
  if (!assignment) return NextResponse.json({ error: "That staff member isn't assigned to this gate." }, { status: 404 });

  await prisma.staffGateAssignment.delete({ where: { id: assignment.id } });

  await writeAuditLog({
    actor: auth.actor,
    action: "GATE_UPDATED",
    entityType: "Gate",
    entityId: gate.id,
    campaignId: params.id,
    before: { staffAssigned: assignment.staff.name },
  });

  return NextResponse.json({ success: true });
}
