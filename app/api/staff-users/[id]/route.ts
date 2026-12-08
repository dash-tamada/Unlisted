import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, resolveActor, ROLES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_TEAM)) {
    return NextResponse.json({ error: "You don't have permission to remove team members." }, { status: 403 });
  }

  const staff = await prisma.staffUser.findUnique({ where: { id: params.id } });
  if (!staff) return NextResponse.json({ error: "User not found" }, { status: 404 });

  // An org actor may only remove accounts inside their own organization,
  // and never the organization's own EVENT_PARTNER owner account or a
  // platform ADMIN — mirrors the same restriction in POST above.
  if (actor.kind === "staff") {
    if (!actor.staffUser.organizationId || staff.organizationId !== actor.staffUser.organizationId) {
      return NextResponse.json({ error: "You don't have access to that account." }, { status: 403 });
    }
    if (staff.role === ROLES.EVENT_PARTNER || staff.role === ROLES.ADMIN || staff.role === ROLES.SUPER_ADMIN) {
      return NextResponse.json({ error: "You can't remove that account." }, { status: 403 });
    }
  }

  await prisma.staffUser.delete({ where: { id: params.id } });

  await writeAuditLog({
    actor,
    action: "STAFF_DELETED",
    entityType: "StaffUser",
    entityId: staff.id,
    before: { name: staff.name, mobile: staff.mobile, role: staff.role },
  });

  return NextResponse.json({ success: true });
}
