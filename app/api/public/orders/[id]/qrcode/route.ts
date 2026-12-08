import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { toResponseBody } from "@/lib/binary-response";

// Public (no session) — reachable with the order's own cuid, same
// "unguessable id is the access control" model as
// app/api/public/tickets/[id]/qrcode/route.ts. Unlike that route (which
// encodes a specific Ticket's real uniqueCode — the value the staff
// Scanner tool actually checks in), this encodes the order-level "Booking
// ID" display string shown everywhere else in this codebase
// (order.id.slice(-8).toUpperCase() — see lib/tickets.ts#finalizePaidOrder,
// app/orders/[id]/page.tsx, components/public/NativeTicketCheckout.tsx).
// That string is a display label, not a lookup key: scanning this QR
// reproduces what's already printed as text, it is NOT a substitute for
// each ticket's own real check-in QR at app/api/public/tickets/[id]/
// qrcode/route.ts, and the staff Scanner does not accept it.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  // R2-14: accepts either the legacy primary-key id or the publicToken.
  const order = await prisma.order.findFirst({ where: { OR: [{ id: params.id }, { publicToken: params.id }] } });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  // Withheld once refunded/cancelled — same reasoning as the per-ticket
  // route: no point handing out a working-looking QR for a booking that's
  // no longer valid.
  if (order.status === "REFUNDED" || order.status === "CANCELLED") {
    return NextResponse.json({ error: "This booking is no longer valid." }, { status: 403 });
  }

  const bookingId = order.id.slice(-8).toUpperCase();
  const buffer = await generateQrPngBuffer(bookingId);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
    },
  });
}
