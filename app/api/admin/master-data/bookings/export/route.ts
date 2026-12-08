import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import {
  BOOKING_CREATED_BY,
  EXPORT_ROW_CAP,
  buildBookingsWhere,
  campaignSourceSelect,
  deriveEventSource,
  eventSourceLabel,
} from "@/lib/master-data";

/**
 * Bookings tab export — .xlsx or .csv, same lib/excel.ts-style
 * XLSX.utils.aoa_to_sheet + XLSX.write + lib/binary-response.ts#toResponseBody
 * pattern already used in production by app/api/templates/quiz-sample/route.ts.
 * Uses the EXACT SAME buildBookingsWhere() as the list route
 * (app/api/admin/master-data/bookings/route.ts) so an exported file can
 * never disagree with what the admin sees on screen for the same filters.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildBookingsWhere(searchParams);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const total = await prisma.order.count({ where });
  if (total > EXPORT_ROW_CAP) {
    return NextResponse.json(
      {
        error: `This export would include ${total.toLocaleString()} bookings, over the ${EXPORT_ROW_CAP.toLocaleString()}-row export limit. Narrow your filters (date range, event, or status) and try again.`,
      },
      { status: 422 }
    );
  }

  const orders = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      campaign: { select: campaignSourceSelect() },
      ticketPhase: { include: { ticketType: { select: { name: true } } } },
    },
  });

  const header = [
    "Booking ID",
    "Event",
    "Event Source",
    "Buyer Name",
    "Mobile",
    "Email",
    "Ticket Type",
    "Quantity",
    "Amount (Rs)",
    "Status",
    "Booked At",
    "Paid At",
    "Created By",
  ];
  const rows = orders.map((o) => {
    const source = deriveEventSource(o.campaign);
    return [
      o.id,
      o.campaign.name,
      eventSourceLabel(source),
      o.buyerName,
      o.buyerMobile,
      o.buyerEmail || "",
      o.ticketPhase.ticketType.name,
      o.quantity,
      (o.totalPaise / 100).toFixed(2),
      o.status,
      o.createdAt.toISOString(),
      o.paidAt ? o.paidAt.toISOString() : "",
      BOOKING_CREATED_BY,
    ];
  });

  const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
  sheet["!cols"] = header.map(() => ({ wch: 20 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Bookings");
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });

  const contentType =
    format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="bookings-export.${format}"`,
    },
  });
}
