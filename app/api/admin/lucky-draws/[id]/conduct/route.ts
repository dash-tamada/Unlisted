import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { LUCKY_DRAW_STATUSES, normalizeLuckyDrawPrizes, totalWinnerSlots } from "@/lib/lucky-draw";
import { pickWinners } from "@/lib/lucky-draw-server";

// Runs the draw. Deliberately one-shot: a draw that has already produced
// winners refuses to run again, because re-rolling a result people have
// already seen on the public page is not something an accidental double
// click should be able to do.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
    return NextResponse.json({ error: "You don't have permission to conduct lucky draws." }, { status: 403 });
  }

  const draw = await prisma.luckyDraw.findUnique({ where: { id: params.id } });
  if (!draw) return NextResponse.json({ error: "Lucky draw not found" }, { status: 404 });
  if (actor.kind === "staff" && draw.organizationId !== actor.staffUser.organizationId) {
    return NextResponse.json({ error: "You don't have access to that draw." }, { status: 403 });
  }
  if (draw.drawnAt) {
    return NextResponse.json({ error: "This draw has already been conducted." }, { status: 409 });
  }

  const prizes = normalizeLuckyDrawPrizes(draw.prizes);
  if (prizes.length === 0) {
    return NextResponse.json({ error: "Add at least one prize before conducting the draw." }, { status: 400 });
  }
  if (prizes.some((p) => !p.title.trim())) {
    return NextResponse.json({ error: "Every prize needs a name." }, { status: 400 });
  }

  const entrants = await prisma.registrationFormSubmission.findMany({
    where: { formId: draw.formId, ...(draw.verifiedOnly ? { otpVerified: true } : {}) },
    select: { id: true, mobile: true },
  });
  if (entrants.length === 0) {
    return NextResponse.json({ error: "No eligible responses to draw from yet." }, { status: 400 });
  }

  const winners = pickWinners(entrants, prizes);

  try {
    // One transaction: either the winners exist and the draw is marked done,
    // or neither happened. A half-written result would be unrecoverable,
    // since the route refuses to re-run.
    await prisma.$transaction([
      prisma.luckyDrawWinner.createMany({
        data: winners.map((w) => ({
          drawId: draw.id,
          submissionId: w.submissionId,
          mobile: w.mobile,
          prizeId: w.prizeId,
          prizeTitle: w.prizeTitle,
          position: w.position,
        })),
      }),
      prisma.luckyDraw.update({
        where: { id: draw.id },
        data: { status: LUCKY_DRAW_STATUSES.DRAWN, drawnAt: new Date() },
      }),
    ]);
  } catch (err) {
    return prismaErrorResponse(err, "Could not conduct this draw.");
  }

  return NextResponse.json({
    ok: true,
    winnerCount: winners.length,
    // Fewer entrants than prize slots is a real outcome, not a failure —
    // reported so the admin isn't left wondering where the rest went.
    slots: totalWinnerSlots(prizes),
    shortfall: Math.max(0, totalWinnerSlots(prizes) - winners.length),
  });
}
