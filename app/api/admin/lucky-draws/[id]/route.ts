import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { LUCKY_DRAW_STATUSES, normalizeLuckyDrawPrizes, totalWinnerSlots, normalizeDrawTheme } from "@/lib/lucky-draw";

async function loadAccessible(actorOrgId: string | null | undefined, id: string, isPlatform: boolean) {
  const draw = await prisma.luckyDraw.findUnique({
    where: { id },
    include: {
      form: { select: { id: true, name: true, code: true, _count: { select: { submissions: true } } } },
      winners: { orderBy: [{ prizeTitle: "asc" }, { position: "asc" }] },
    },
  });
  if (!draw) return { draw: null, allowed: false };
  if (isPlatform) return { draw, allowed: true };
  return { draw, allowed: !!actorOrgId && draw.organizationId === actorOrgId };
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { draw, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!draw) return NextResponse.json({ error: "Lucky draw not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that draw." }, { status: 403 });

  const prizes = normalizeLuckyDrawPrizes(draw.prizes);

  // Eligible = the entrants the draw would actually run over right now, which
  // is narrower than the form's total when verifiedOnly is set.
  const eligibleCount = await prisma.registrationFormSubmission.count({
    where: { formId: draw.formId, ...(draw.verifiedOnly ? { otpVerified: true } : {}) },
  });

  return NextResponse.json({
    draw: {
      id: draw.id,
      name: draw.name,
      code: draw.code,
      status: draw.status,
      drawAt: draw.drawAt,
      drawnAt: draw.drawnAt,
      verifiedOnly: draw.verifiedOnly,
      prizes,
      theme: normalizeDrawTheme(draw.theme),
      winnerSlots: totalWinnerSlots(prizes),
      form: { id: draw.form.id, name: draw.form.name, code: draw.form.code },
      responseCount: draw.form._count.submissions,
      eligibleCount,
      winners: draw.winners.map((w) => ({
        id: w.id,
        mobile: w.mobile,
        prizeId: w.prizeId,
        prizeTitle: w.prizeTitle,
        position: w.position,
      })),
    },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
    return NextResponse.json({ error: "You don't have permission to edit lucky draws." }, { status: 403 });
  }

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { draw, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!draw) return NextResponse.json({ error: "Lucky draw not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that draw." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const data: Record<string, unknown> = {};

  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: "Draw name is required." }, { status: 400 });
    data.name = name;
  }
  if (typeof body?.drawAt === "string" && body.drawAt) {
    const parsed = new Date(body.drawAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Draw date is not a valid date." }, { status: 400 });
    }
    data.drawAt = parsed;
  }
  if (typeof body?.verifiedOnly === "boolean") data.verifiedOnly = body.verifiedOnly;

  // Draw artwork — normalized to the {logo, background} shape and stored as
  // JSON. Editable at any time (unlike prizes), including after the draw, so
  // the winners page can be dressed up for the announcement.
  if (body?.theme !== undefined) {
    data.theme = normalizeDrawTheme(body.theme);
  }

  if (body?.prizes !== undefined) {
    // Prizes are frozen once the draw has run — the winners table snapshots
    // titles, and editing the offer afterwards would make the public page
    // contradict its own result.
    if (draw.status === LUCKY_DRAW_STATUSES.DRAWN) {
      return NextResponse.json({ error: "Prizes can't be changed after the draw has been conducted." }, { status: 409 });
    }
    data.prizes = normalizeLuckyDrawPrizes(body.prizes);
  }

  if (typeof body?.status === "string") {
    // Only the manual stop/reopen switch is settable here. DRAWN is set by
    // the conduct route alone, so a draw can never be marked done without
    // winners actually having been picked.
    if (body.status === LUCKY_DRAW_STATUSES.STOPPED) {
      data.status = LUCKY_DRAW_STATUSES.STOPPED;
    } else if (body.status === LUCKY_DRAW_STATUSES.SCHEDULED) {
      data.status = draw.drawnAt ? LUCKY_DRAW_STATUSES.DRAWN : LUCKY_DRAW_STATUSES.SCHEDULED;
    } else {
      return NextResponse.json({ error: "That status can't be set directly." }, { status: 400 });
    }
  }

  try {
    const updated = await prisma.luckyDraw.update({ where: { id: params.id }, data });
    return NextResponse.json({ draw: updated });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save this lucky draw.");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
    return NextResponse.json({ error: "You don't have permission to delete lucky draws." }, { status: 403 });
  }

  const isPlatform = actor.kind !== "staff";
  const orgId = actor.kind === "staff" ? actor.staffUser.organizationId : null;
  const { draw, allowed } = await loadAccessible(orgId, params.id, isPlatform);
  if (!draw) return NextResponse.json({ error: "Lucky draw not found" }, { status: 404 });
  if (!allowed) return NextResponse.json({ error: "You don't have access to that draw." }, { status: 403 });

  await prisma.luckyDraw.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
