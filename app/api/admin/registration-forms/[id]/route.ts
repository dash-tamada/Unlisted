import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { normalizeActivityFormConfig } from "@/lib/activity-form";

/** Tenant boundary: a partner may only ever touch their own organization's
 *  forms. Mirrors requireOrganizationAccess() for campaigns. */
async function loadAccessible(actorOrgId: string | null | undefined, id: string, isPlatform: boolean) {
  const form = await prisma.registrationForm.findUnique({
    where: { id },
    include: {
      _count: { select: { submissions: true } },
      luckyDraw: { select: { id: true, name: true, code: true, status: true, drawAt: true, drawnAt: true } },
    },
  });
  if (!form) return { form: null, allowed: false };
  if (isPlatform) return { form, allowed: true };
  return { form, allowed: !!actorOrgId && form.organizationId === actorOrgId };
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { form, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that form." }, { status: 403 });

  return NextResponse.json({
    form: {
      id: form.id,
      name: form.name,
      code: form.code,
      expiresAt: form.expiresAt,
      createdAt: form.createdAt,
      submissionCount: form._count.submissions,
      config: normalizeActivityFormConfig(form.config),
      configured: form.config !== null,
      luckyDraw: form.luckyDraw,
    },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
    return NextResponse.json({ error: "You don't have permission to edit forms." }, { status: 403 });
  }

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { form, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that form." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const data: Record<string, unknown> = {};

  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: "Form name is required." }, { status: 400 });
    data.name = name;
  }
  if (body?.expiresAt !== undefined) {
    if (body.expiresAt === null || body.expiresAt === "") {
      data.expiresAt = null;
    } else {
      const parsed = new Date(body.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: "Expiry date is not a valid date." }, { status: 400 });
      }
      data.expiresAt = parsed;
    }
  }
  // Normalised on the way in so an arbitrary blob can never reach the column.
  if (body?.config !== undefined) data.config = normalizeActivityFormConfig(body.config);

  try {
    const updated = await prisma.registrationForm.update({ where: { id: params.id }, data });
    return NextResponse.json({ form: updated });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save this form.");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
    return NextResponse.json({ error: "You don't have permission to delete forms." }, { status: 403 });
  }

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { form, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that form." }, { status: 403 });

  // Submissions cascade with the form — deleting a form deletes the data
  // collected through it, which is why the UI confirms with the count.
  await prisma.registrationForm.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
