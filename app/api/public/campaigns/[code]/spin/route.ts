import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { attemptCookieName } from "@/lib/public-attempt";
import { pickSegmentIndex, WheelSegmentData } from "@/lib/wheel";
import { generateUniqueRewardCode } from "@/lib/reward-claim";
import { recordDisplaySpinResult } from "@/lib/wheel-display";
import { DEFAULT_SPIN_DURATION_MS } from "@/lib/wheel-rotation";
import { rateLimitByIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "campaign-spin", 20, 60);
  if (limited) return limited;

  try {
    return await handleSpin(req, params);
  } catch (err) {
    // Without this, an unexpected error here (a schema/database mismatch, a
    // dropped pool connection) returns Next.js's generic HTML error page.
    // The client's `await res.json()` then throws trying to parse HTML, lands
    // in its own catch, and tells the participant to check their connection —
    // which sends everyone chasing the wrong problem. Same crash-safety
    // wrapper the register route already carries, for the same reason.
    console.error("[spin] Unexpected error", err);
    return prismaErrorResponse(err, "Something went wrong while spinning. Please try again.", { exposeDetail: false });
  }
}

async function handleSpin(req: NextRequest, params: { code: string }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE" || campaign.type !== "SPIN_WHEEL") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const attemptId = req.cookies.get(attemptCookieName(campaign.code))?.value;
  if (!attemptId) {
    return NextResponse.json({ error: "Please register before spinning." }, { status: 401 });
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: { rewardClaim: true },
  });
  if (!attempt || attempt.campaignId !== campaign.id) {
    return NextResponse.json({ error: "Registration not found." }, { status: 401 });
  }

  // Idempotent — a participant only ever gets one spin. If they've already
  // spun (e.g. a duplicate click, or a retry after a network blip), hand
  // back the same result instead of spinning again. The claim flag comes
  // from the row that already exists, never from re-reading the segment
  // config, so a slice the organiser has since edited can't retroactively
  // grant or revoke a gift code someone was already shown.
  if (attempt.status === "SUBMITTED") {
    return NextResponse.json({
      rewardWon: attempt.rewardWon,
      segmentIndex: null,
      totalSegments: Array.isArray(campaign.wheelSegments) ? campaign.wheelSegments.length : 0,
      requiresClaim: !!attempt.rewardClaim,
    });
  }

  const segments = Array.isArray(campaign.wheelSegments) ? (campaign.wheelSegments as unknown as WheelSegmentData[]) : [];
  if (segments.length === 0) {
    return NextResponse.json({ error: "This campaign's wheel has not been configured yet." }, { status: 400 });
  }

  // The server picks the winning segment — the client only animates to
  // whatever index comes back, so the outcome can't be influenced from the
  // browser. lib/wheel.ts turns each slice's "one win in every N spins"
  // rate into the actual pick, using the campaign's own history: how many
  // spins have happened and how many times each reward has gone out. That
  // history has to be read inside the transaction, or two people tapping
  // Spin at the same instant would both read the same counts and could both
  // be handed a once-per-50-spins prize.
  const { segmentIndex, rewardWon, rewardClaim } = await prisma.$transaction(async (tx) => {
    const [spinsSoFar, winCountRows] = await Promise.all([
      tx.attempt.count({ where: { campaignId: campaign.id, status: "SUBMITTED" } }),
      tx.attempt.groupBy({
        by: ["rewardWon"],
        where: { campaignId: campaign.id, status: "SUBMITTED", rewardWon: { not: null } },
        _count: { rewardWon: true },
      }),
    ]);
    const winCounts = new Map<string, number>(
      winCountRows.map((row) => [row.rewardWon as string, row._count.rewardWon])
    );

    const idx = pickSegmentIndex(segments, { spinsSoFar, winCounts });
    const segment = segments[idx];
    const reward = segment.label;

    await tx.attempt.update({
      where: { id: attempt.id },
      data: {
        status: "SUBMITTED",
        rewardWon: reward,
        submittedAt: new Date(),
      },
    });

    // Slices marked "collected at the counter" mint a claim code here, in
    // the same transaction that decided the outcome — so a code can never
    // exist without the spin that earned it, or vice versa.
    const claim = segment.requiresClaim
      ? await tx.rewardClaim.create({
          data: {
            campaignId: campaign.id,
            attemptId: attempt.id,
            uniqueCode: await generateUniqueRewardCode(tx),
            rewardLabel: reward,
          },
          select: { id: true, uniqueCode: true },
        })
      : null;

    // Dual-Screen Spin Wheel — this is the ONE place a spin result is ever
    // decided (spec section 10). If this attempt is linked to a display
    // session, the exact same result gets mirrored onto it in this exact
    // same transaction — never a second, independently-computed outcome.
    // A no-op when attempt.displaySessionId is null (every mobile-only spin).
    await recordDisplaySpinResult(tx, attempt.displaySessionId, idx, reward, DEFAULT_SPIN_DURATION_MS);

    return { segmentIndex: idx, rewardWon: reward, rewardClaim: claim };
  });

  // The code itself is deliberately NOT returned here — the spin response
  // is consumed while the wheel is still turning. The result page fetches
  // it separately once the reveal hold has elapsed; this flag only tells
  // the client that a code is coming.
  return NextResponse.json({
    rewardWon,
    segmentIndex,
    totalSegments: segments.length,
    requiresClaim: !!rewardClaim,
  });
}
