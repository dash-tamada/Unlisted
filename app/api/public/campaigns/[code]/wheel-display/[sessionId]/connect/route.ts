import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { claimDisplaySession } from "@/lib/wheel-display";

/** Called by the mobile page the instant it loads with `?display=&token=`
 *  params, BEFORE the registration form is shown — this is what actually
 *  enforces "one active participant per display screen, no takeover" (spec
 *  sections 18/19). A second phone scanning the same QR while this one is
 *  mid-flow gets a 409 here and never even sees the registration form.
 *
 *  `token` must match the session's current joinToken (see
 *  lib/wheel-display.ts's schema comment) — an old, previously-scanned or
 *  cached QR image encodes a stale token and is reported distinctly
 *  (EXPIRED_QR) from a genuine live conflict (BUSY), since those need
 *  different messages: "scan the screen again" vs. "please wait." */
export async function POST(req: NextRequest, { params }: { params: { code: string; sessionId: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE" || campaign.type !== "SPIN_WHEEL" || !campaign.externalScreenEnabled) {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const token = req.nextUrl.searchParams.get("token") || "";
  if (!token) {
    return NextResponse.json({ error: "This QR code is missing required info — please scan the screen again." }, { status: 400 });
  }

  const result = await claimDisplaySession(params.sessionId, campaign.id, token);
  if (!result.ok) {
    if (result.reason === "NOT_FOUND") {
      return NextResponse.json({ error: "This display screen link is no longer valid.", reason: result.reason }, { status: 404 });
    }
    if (result.reason === "EXPIRED_QR") {
      return NextResponse.json(
        { error: "This QR code is no longer active — please scan the screen again.", reason: result.reason },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Spin Wheel is currently in use. Please wait a moment and scan again.", reason: result.reason },
      { status: 409 }
    );
  }

  return NextResponse.json({ connected: true });
}
