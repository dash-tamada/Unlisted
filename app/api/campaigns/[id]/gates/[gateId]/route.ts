import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, hasCapability, requireOrganizationAccess, resolveActor } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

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

export async function PATCH(req: NextRequest, { params }: { params: { id: string; gateId: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gate = await prisma.gate.findUnique({ where: { id: params.gateId } });
  if (!gate || gate.campaignId !== params.id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: { name?: string; description?: string | null; active?: boolean } = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (typeof body.description === "string" || body.description === null) data.description = body.description ? String(body.description).trim() : null;
  if (typeof body.active === "boolean") data.active = body.active;

  const updated = await prisma.gate.update({ where: { id: params.gateId }, data });

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const beforeVal = (gate as unknown as Record<string, unknown>)[key];
    const afterVal = (updated as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
      before[key] = beforeVal;
      after[key] = afterVal;
    }
  }
  if (Object.keys(after).length > 0) {
    await writeAuditLog({ actor: auth.actor, action: "GATE_UPDATED", entityType: "Gate", entityId: gate.id, campaignId: params.id, before, after });
  }

  return NextResponse.json({ gate: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; gateId: string } }) {
  const auth = await authorize(req, params.id);
  if (auth.error) return auth.error;

  const gate = await prisma.gate.findUnique({ where: { id: params.gateId }, include: { _count: { select: { tickets: true } } } });
  if (!gate || gate.campaignId !== params.id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  // Gates with tickets already issued against them are audit-relevant —
  // disable instead of deleting (same reasoning as TicketPhase's
  // onDelete: Restrict in the schema, just enforced here at the app layer
  // since Ticket.gateId is nullable rather than required).
  if (gate._count.tickets > 0) {
    return NextResponse.json({ error: "This gate has tickets issued against it — disable it instead of deleting." }, { status: 409 });
  }

  await prisma.gate.delete({ where: { id: params.gateId } });

  await writeAuditLog({ actor: auth.actor, action: "GATE_DELETED", entityType: "Gate", entityId: gate.id, campaignId: params.id, before: { name: gate.name, code: gate.code } });

  return NextResponse.json({ success: true });
}
