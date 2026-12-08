import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor } from "@/lib/permissions";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { luckyDrawPublicUrl } from "@/lib/lucky-draw";
import { toResponseBody } from "@/lib/binary-response";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const draw = await prisma.luckyDraw.findUnique({ where: { id: params.id } });
  if (!draw) return NextResponse.json({ error: "Lucky draw not found" }, { status: 404 });
  if (actor.kind === "staff" && draw.organizationId !== actor.staffUser.organizationId) {
    return NextResponse.json({ error: "You don't have access to that draw." }, { status: 403 });
  }

  const buffer = await generateQrPngBuffer(luckyDrawPublicUrl(draw.code));
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download ? { "Content-Disposition": `attachment; filename="${draw.code}-qrcode.png"` } : {}),
      "Cache-Control": "no-store",
    },
  });
}
