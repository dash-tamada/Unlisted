import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { toResponseBody } from "@/lib/binary-response";

// Public (no session) — reachable using the claim's cuid, which the
// participant only ever sees on their own result page (that page needs the
// attempt cookie to load at all). Same "unguessable id is the secret"
// convention as the ticket and event-registration QR routes.
//
// The QR encodes the raw uniqueCode text, not a URL, so a generic phone
// camera just shows the code rather than opening anything — only the staff
// Gift Counter tool, which requires a staff login, can mark it collected.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const claim = await prisma.rewardClaim.findUnique({ where: { id: params.id } });
  if (!claim) return NextResponse.json({ error: "Reward not found" }, { status: 404 });

  const buffer = await generateQrPngBuffer(claim.uniqueCode);
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download ? { "Content-Disposition": `attachment; filename="${claim.uniqueCode}-reward.png"` } : {}),
      "Cache-Control": "no-store",
    },
  });
}
