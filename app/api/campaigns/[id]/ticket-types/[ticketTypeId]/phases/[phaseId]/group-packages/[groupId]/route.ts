import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

async function loadPackage(campaignId: string, ticketTypeId: string, phaseId: string, groupId: string) {
  const pkg = await prisma.groupTicketPackage.findUnique({
    where: { id: groupId },
    include: { ticketPhase: { include: { ticketType: true } }, _count: { select: { orders: true } } },
  });
  if (!pkg || pkg.ticketPhaseId !== phaseId || pkg.ticketPhase.ticketTypeId !== ticketTypeId || pkg.ticketPhase.ticketType.campaignId !== campaignId) {
    return null;
  }
  return pkg;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string; phaseId: string; groupId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const pkg = await loadPackage(params.id, params.ticketTypeId, params.phaseId, params.groupId);
  if (!pkg) return NextResponse.json({ error: "Group package not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (typeof body.active === "boolean") data.active = body.active;
  if (body.maxPerOrder !== undefined) {
    if (body.maxPerOrder === null || body.maxPerOrder === "") {
      data.maxPerOrder = null;
    } else {
      // GO-16/GO-18: maxPerOrder is an Int column — a fractional/NaN value was
      // written straight through and failed at the DB as an unhandled 500.
      const maxPerOrder = Number(body.maxPerOrder);
      if (!Number.isInteger(maxPerOrder) || maxPerOrder < 1) {
        return NextResponse.json({ error: "Enter a valid maximum tickets per order, or leave it blank." }, { status: 400 });
      }
      data.maxPerOrder = maxPerOrder;
    }
  }
  // Pricing/personCount are intentionally not editable after creation —
  // changing what a package actually charges should be a new package, not
  // a silent edit to one that may already have orders against it. Toggle
  // `active` off and create a replacement instead.

  const updated = await prisma.groupTicketPackage.update({ where: { id: params.groupId }, data });

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const beforeVal = (pkg as unknown as Record<string, unknown>)[key];
    const afterVal = (updated as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
      before[key] = beforeVal;
      after[key] = afterVal;
    }
  }
  if (Object.keys(after).length > 0) {
    await writeAuditLog({
      actor: auth.actor,
      action: "GROUP_PACKAGE_UPDATED",
      entityType: "GroupTicketPackage",
      entityId: pkg.id,
      campaignId: params.id,
      before,
      after,
    });
  }

  return NextResponse.json({ groupPackage: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string; phaseId: string; groupId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const pkg = await loadPackage(params.id, params.ticketTypeId, params.phaseId, params.groupId);
  if (!pkg) return NextResponse.json({ error: "Group package not found" }, { status: 404 });

  if (pkg._count.orders > 0) {
    return NextResponse.json({ error: "This package has real orders against it — mark it inactive instead of deleting." }, { status: 409 });
  }

  await prisma.groupTicketPackage.delete({ where: { id: params.groupId } });

  await writeAuditLog({
    actor: auth.actor,
    action: "GROUP_PACKAGE_DELETED",
    entityType: "GroupTicketPackage",
    entityId: pkg.id,
    campaignId: params.id,
    before: { name: pkg.name, personCount: pkg.personCount, finalPrice: pkg.finalPrice },
  });

  return NextResponse.json({ success: true });
}
