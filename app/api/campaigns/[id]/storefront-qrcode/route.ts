import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { eventStorefrontPublicUrl } from "@/lib/slug";
import { toResponseBody } from "@/lib/binary-response";

/**
 * QR code for the storefront event details / ticket purchase page
 * (app/campaign/[code]/event/page.tsx) — what the Events list's "QR Code"
 * button downloads, and what a customer scans to land straight on "book
 * tickets" for this event, rather than the quiz/spin-wheel start screen
 * /api/campaigns/[id]/qrcode encodes (which requires startMediaUrl and
 * doesn't apply to a ticketed event) or the Event Registration QR at
 * /api/campaigns/[id]/event/qrcode (a separate self-service RSVP flow).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const url = eventStorefrontPublicUrl(campaign.code);
  const buffer = await generateQrPngBuffer(url);
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download
        ? { "Content-Disposition": `attachment; filename="${campaign.code}-event-qrcode.png"` }
        : {}),
      "Cache-Control": "no-store",
    },
  });
}
