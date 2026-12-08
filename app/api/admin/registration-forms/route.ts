import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { generateUniqueFormCode } from "@/lib/registration-forms";
import { generateUniqueDrawCode } from "@/lib/lucky-draw-server";

// Named, shareable registration forms. Org-scoped the same way campaigns
// are: a platform admin sees every form, a partner only their own.

export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.VIEW_ATTENDEES)) {
    return NextResponse.json({ error: "You don't have permission to view registration forms." }, { status: 403 });
  }

  const orgFilter =
    actor.kind === "staff" ? { organizationId: actor.staffUser.organizationId ?? "__none__" } : {};

  try {
    const forms = await prisma.registrationForm.findMany({
      where: orgFilter,
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { submissions: true } } },
    });

    return NextResponse.json({
      forms: forms.map((f) => ({
        id: f.id,
        name: f.name,
        code: f.code,
        expiresAt: f.expiresAt,
        createdAt: f.createdAt,
        submissionCount: f._count.submissions,
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load registration forms.");
  }
}

export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let organizationId: string | null = null;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to create forms." }, { status: 403 });
    }
    if (!actor.staffUser.organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    organizationId = actor.staffUser.organizationId;
  }

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Form name is required." }, { status: 400 });
  if (name.length > 120) return NextResponse.json({ error: "Form name must be 120 characters or fewer." }, { status: 400 });

  let expiresAt: Date | null = null;
  if (typeof body?.expiresAt === "string" && body.expiresAt) {
    const parsed = new Date(body.expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Expiry date is not a valid date." }, { status: 400 });
    }
    expiresAt = parsed;
  }

  // Lucky Draw is opted into at form-creation time: when it's on, the form's
  // confirmation message links entrants to the draw's landing page, so the
  // draw has to exist by the time the first response comes in.
  const luckyDrawEnabled = body?.luckyDrawEnabled === true;
  let drawAt: Date | null = null;
  if (luckyDrawEnabled) {
    const raw = typeof body?.luckyDrawAt === "string" ? body.luckyDrawAt : "";
    const parsed = raw ? new Date(raw) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Lucky draw date and time is required." }, { status: 400 });
    }
    drawAt = parsed;
  }

  try {
    const code = await generateUniqueFormCode();
    const form = await prisma.registrationForm.create({
      data: { name, code, expiresAt, organizationId },
    });

    if (luckyDrawEnabled && drawAt) {
      const drawCode = await generateUniqueDrawCode();
      await prisma.luckyDraw.create({
        data: {
          name: `${name} — Lucky Draw`,
          code: drawCode,
          formId: form.id,
          drawAt,
          organizationId,
        },
      });
    }

    return NextResponse.json({ form }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not create this form.");
  }
}
