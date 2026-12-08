import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { wheelDisplayJoinUrl } from "@/lib/wheel-display";
import { toResponseBody } from "@/lib/binary-response";

/** Public QR image for a WheelDisplaySession — fetched by the Display
 *  Screen page's <img> tag, whose src is versioned with the session's
 *  current joinToken (`?v=<token>`, see the state route). That's what keeps
 *  this cacheable *and* always fresh: the image for one token can be cached
 *  aggressively (it can never change while that token is live), and the
 *  browser naturally re-fetches under a new URL the moment the display page
 *  observes the token rotate — no need to poll this route itself. Same
 *  generateQrPngBuffer() helper and response shape already used by the
 *  ticket/tracking-link QR routes. */
export async function GET(_req: NextRequest, { params }: { params: { code: string; sessionId: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!campaign || campaign.type !== "SPIN_WHEEL") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const session = await prisma.wheelDisplaySession.findUnique({ where: { id: params.sessionId } });
  if (!session || session.campaignId !== campaign.id) {
    return NextResponse.json({ error: "This display screen link is no longer valid." }, { status: 404 });
  }

  const buffer = await generateQrPngBuffer(wheelDisplayJoinUrl(campaign.code, params.sessionId, session.joinToken));

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
