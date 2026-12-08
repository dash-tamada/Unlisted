import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { trackingLinkPublicUrl } from "@/lib/tracking-links";
import { toResponseBody } from "@/lib/binary-response";

/** Admin-only QR download for a Tracking Link's /go/<slug> URL — printable
 *  for a poster/booth/influencer's story, same pattern as the ticket and
 *  registration QR routes, just gated behind campaign management access
 *  instead of being publicly fetchable (unlike those, this isn't something
 *  a buyer holds — only staff generating promotional material need it). */
export async function GET(req: NextRequest, { params }: { params: { id: string; linkId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TRACKING_LINKS);
  if ("error" in auth) return auth.error;

  const link = await prisma.trackingLink.findUnique({ where: { id: params.linkId } });
  if (!link || link.campaignId !== params.id) return NextResponse.json({ error: "Tracking link not found." }, { status: 404 });

  const buffer = await generateQrPngBuffer(trackingLinkPublicUrl(link.slug));
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download ? { "Content-Disposition": `attachment; filename="${link.slug}-qrcode.png"` } : {}),
      "Cache-Control": "no-store",
    },
  });
}
