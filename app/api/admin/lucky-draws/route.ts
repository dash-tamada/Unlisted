import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { normalizeLuckyDrawPrizes, totalWinnerSlots } from "@/lib/lucky-draw";
import { generateUniqueDrawCode } from "@/lib/lucky-draw-server";

// Lucky draws, each run over the responses to one registration form.
// Org-scoped exactly like forms and campaigns.

export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const orgFilter =
    actor.kind === "staff" ? { organizationId: actor.staffUser.organizationId ?? "__none__" } : {};

  try {
    const draws = await prisma.luckyDraw.findMany({
      where: orgFilter,
      orderBy: { createdAt: "desc" },
      include: {
        form: { select: { id: true, name: true, _count: { select: { submissions: true } } } },
        _count: { select: { winners: true } },
      },
    });

    return NextResponse.json({
      draws: draws.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        status: d.status,
        drawAt: d.drawAt,
        drawnAt: d.drawnAt,
        formId: d.formId,
        formName: d.form.name,
        entrantCount: d.form._count.submissions,
        prizeCount: normalizeLuckyDrawPrizes(d.prizes).length,
        winnerSlots: totalWinnerSlots(normalizeLuckyDrawPrizes(d.prizes)),
        winnerCount: d._count.winners,
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load lucky draws.");
  }
}

export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let organizationId: string | null = null;
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to create lucky draws." }, { status: 403 });
    }
    if (!actor.staffUser.organizationId) {
      return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 400 });
    }
    organizationId = actor.staffUser.organizationId;
  }

  const body = await req.json().catch(() => null);
  const formId = typeof body?.formId === "string" ? body.formId : "";
  if (!formId) return NextResponse.json({ error: "Pick the registration form to draw from." }, { status: 400 });

  const form = await prisma.registrationForm.findUnique({
    where: { id: formId },
    include: { luckyDraw: { select: { id: true } } },
  });
  if (!form) return NextResponse.json({ error: "That registration form doesn't exist." }, { status: 404 });
  if (actor.kind === "staff" && form.organizationId !== actor.staffUser.organizationId) {
    return NextResponse.json({ error: "You don't have access to that form." }, { status: 403 });
  }
  if (form.luckyDraw) {
    return NextResponse.json({ error: "That form already has a lucky draw." }, { status: 409 });
  }

  const drawAtRaw = typeof body?.drawAt === "string" ? body.drawAt : "";
  const drawAt = drawAtRaw ? new Date(drawAtRaw) : null;
  if (!drawAt || Number.isNaN(drawAt.getTime())) {
    return NextResponse.json({ error: "Lucky draw date and time is required." }, { status: 400 });
  }

  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : `${form.name} — Lucky Draw`;

  try {
    const code = await generateUniqueDrawCode();
    const draw = await prisma.luckyDraw.create({
      data: { name, code, formId, drawAt, organizationId: organizationId ?? form.organizationId },
    });
    return NextResponse.json({ draw }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not create this lucky draw.");
  }
}
