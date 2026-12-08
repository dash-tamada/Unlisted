import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { campaignPublicUrl } from "@/lib/slug";
import { toResponseBody } from "@/lib/binary-response";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const url = campaignPublicUrl(campaign.code);
  const buffer = await generateQrPngBuffer(url);
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download
        ? { "Content-Disposition": `attachment; filename="${campaign.code}-qrcode.png"` }
        : {}),
      "Cache-Control": "no-store",
    },
  });
}
