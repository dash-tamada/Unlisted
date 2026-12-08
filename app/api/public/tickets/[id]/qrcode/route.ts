import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { toResponseBody } from "@/lib/binary-response";

// Public (no session) — reachable with the ticket's cuid, which only shows
// up on the buyer's own post-payment success screen. Same security model
// as the EventRegistration QR route: the QR encodes the raw uniqueCode
// text (not a URL), so a generic scanner just displays the code — only the
// staff Scanner tool (its own login required) can actually check it in.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const ticket = await prisma.ticket.findUnique({ where: { id: params.id } });
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

  // Withheld once voided/refunded — no point handing out a working-looking
  // QR for a ticket that will just be rejected at the gate anyway, and it
  // avoids confusing a buyer who refreshes their success page after a
  // refund into thinking the ticket is still valid.
  if (ticket.status === "VOID") {
    return NextResponse.json({ error: "This ticket is no longer valid." }, { status: 403 });
  }

  const buffer = await generateQrPngBuffer(ticket.uniqueCode);
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download ? { "Content-Disposition": `attachment; filename="${ticket.uniqueCode}-qrcode.png"` } : {}),
      "Cache-Control": "no-store",
    },
  });
}
