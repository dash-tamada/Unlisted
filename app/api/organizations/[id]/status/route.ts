import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { ORGANIZATION_STATUSES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

/** Super Admin suspend/enable action on an Event Partner's account (spec
 *  section 22). Two suspend modes:
 *   - "Suspend Account Only": status -> SUSPENDED. requireAdminSession()
 *     already refuses to sign in any staff member of a non-ACTIVE
 *     organization, so this alone locks the whole team out of the portal —
 *     but any of their events that are already LIVE keep selling tickets,
 *     since the storefront never checks Organization.status at all.
 *   - "Suspend Account + Pause All Live Events" (pauseLiveEvents: true):
 *     same account lock, plus salesPaused=true on every LIVE campaign the
 *     org owns — the public checkout/tickets routes check salesPaused
 *     (Phase 5) and stop selling immediately, without touching
 *     Campaign.status itself (a paused event can be un-paused and pick up
 *     exactly where it left off, rather than losing its "went live" state). */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const status = body?.status;
  const pauseLiveEvents = body?.pauseLiveEvents === true;
  if (![ORGANIZATION_STATUSES.ACTIVE, ORGANIZATION_STATUSES.SUSPENDED, ORGANIZATION_STATUSES.DISABLED].includes(status)) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const org = await prisma.organization.findUnique({ where: { id: params.id } });
  if (!org) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  const actor = { kind: "platform-admin" as const, id: admin.user.id, name: admin.user.name };

  const updated = await prisma.organization.update({ where: { id: params.id }, data: { status } });

  let pausedCount = 0;
  if (status !== ORGANIZATION_STATUSES.ACTIVE && pauseLiveEvents) {
    const result = await prisma.campaign.updateMany({
      where: { organizationId: params.id, status: "LIVE", salesPaused: false },
      data: { salesPaused: true },
    });
    pausedCount = result.count;
  }
  // Reactivating an organization does NOT automatically un-pause its
  // events — resuming ticket sales on each paused event is a deliberate,
  // separate action (spec section 22 only describes suspend behavior; an
  // auto-resume on enable could put a partner's event back on sale before
  // they're ready).

  await writeAuditLog({
    actor,
    action: status === ORGANIZATION_STATUSES.ACTIVE ? "ORGANIZATION_ENABLED" : "ORGANIZATION_SUSPENDED",
    entityType: "Organization",
    entityId: updated.id,
    before: { status: org.status },
    after: { status, pausedEventCount: pausedCount || undefined },
  });

  return NextResponse.json({ organization: updated, pausedEventCount: pausedCount });
}
