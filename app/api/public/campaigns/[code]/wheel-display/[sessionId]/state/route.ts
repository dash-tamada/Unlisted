import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readDisplaySessionState, wheelDisplayJoinUrl } from "@/lib/wheel-display";

/** Polled by the external Display Screen page every ~1.2s (see
 *  app/campaign/[code]/wheel-display/[sessionId]/page.tsx). A pure GET —
 *  reachable with just the session's own unguessable id, same
 *  "unguessable id is the access control" model already used by the ticket
 *  QR route and the public order-status route (see those routes' own
 *  comments), since this is a public screen with no admin chrome, not
 *  something requiring a login. Never returns the customer's phone number
 *  or form data (spec section 8) — only a first name once connected. */
export async function GET(_req: NextRequest, { params }: { params: { code: string; sessionId: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.status !== "LIVE" || campaign.type !== "SPIN_WHEEL" || !campaign.externalScreenEnabled) {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const state = await readDisplaySessionState(params.sessionId, campaign.id);
  if (!state) {
    return NextResponse.json({ error: "This display screen link is no longer valid." }, { status: 404 });
  }

  return NextResponse.json({
    ...state,
    campaign: {
      name: campaign.name,
      logoUrl: campaign.logoUrl,
      wheelImageUrl: campaign.wheelImageUrl,
      segments: Array.isArray(campaign.wheelSegments)
        ? (campaign.wheelSegments as unknown as { label: string }[]).map((s) => ({ label: s.label }))
        : [],
    },
    // Only meaningful while status === "READY" (that's the only state with a
    // joinToken) — the display page rebuilds its QR <img> src from this so
    // it refetches the moment the token rotates, instead of showing a
    // stale cached PNG for a QR that's already expired.
    joinUrl: state.status === "READY" ? wheelDisplayJoinUrl(campaign.code, params.sessionId, state.joinToken) : null,
  });
}
