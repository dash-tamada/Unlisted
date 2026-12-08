import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { toResponseBody } from "@/lib/binary-response";

// Public (no admin session) — reachable right after registration using the
// registration's cuid, which the participant only sees on their own success
// page. The QR encodes the raw uniqueCode text, not a URL, so a generic
// camera/QR app just displays the code rather than opening any auto
// check-in page — only the staff Scanner tool (which requires a staff
// login) can actually mark a code used.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  // R2-14: accepts either the legacy primary-key id or the publicToken.
  const registration = await prisma.eventRegistration.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
  });
  if (!registration) return NextResponse.json({ error: "Registration not found" }, { status: 404 });

  // Withheld until the registration has actually been approved — showing
  // the QR/code any earlier would hand out a working check-in credential
  // for a registration nobody's reviewed yet.
  if (registration.status !== "APPROVED" && registration.status !== "CHECKED_IN") {
    return NextResponse.json({ error: "This registration hasn't been approved yet." }, { status: 403 });
  }

  const buffer = await generateQrPngBuffer(registration.uniqueCode);
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download
        ? { "Content-Disposition": `attachment; filename="${registration.uniqueCode}-qrcode.png"` }
        : {}),
      "Cache-Control": "no-store",
    },
  });
}
