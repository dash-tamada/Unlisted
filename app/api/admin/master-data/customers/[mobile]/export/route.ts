import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { normalizeImportedMobile } from "@/lib/validators";
import { getCustomerActivityDetail } from "@/lib/customer-master";

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Downloads one customer's full activity — the Activity popup's Download
 * button. Same getCustomerActivityDetail() call as the GET route above, so
 * the file can never disagree with what the popup shows.
 *
 * xlsx (default): one workbook, one sheet per activity type that has at
 * least one row (Bookings / Competitions / Walk-ins / Company Data) — kept
 * separate rather than one flattened sheet because the four activity types
 * share almost no columns (a booking's ticket type and a walk-in's
 * "Collected By" have nothing in common), so a combined table would be
 * mostly blank cells.
 * csv: a single flattened "Type, Event, Detail, Date" sheet, since a CSV
 * file has only one sheet to work with.
 */
export async function GET(req: NextRequest, { params }: { params: { mobile: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const check = normalizeImportedMobile(params.mobile);
  if (!check.valid) return NextResponse.json({ error: "Invalid mobile number." }, { status: 400 });

  const { searchParams } = req.nextUrl;
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  let detail;
  try {
    detail = await getCustomerActivityDetail(check.value);
  } catch (err) {
    return prismaErrorResponse(err, "Could not build this customer's activity export.");
  }
  if (!detail) return NextResponse.json({ error: "No activity found for this customer." }, { status: 404 });

  const safeName = detail.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "customer";
  const filename = `customer-activity-${safeName}-${detail.mobile}.${format}`;

  const workbook = XLSX.utils.book_new();

  if (format === "csv") {
    const header = ["Type", "Event Name", "Detail", "Status", "Amount", "Date"];
    const rows: (string | number)[][] = [];
    for (const b of detail.bookings) {
      rows.push(["Booking", b.eventName, b.ticketTypeName + " x" + b.quantity, b.status, rupees(b.totalPaise), b.createdAt.toISOString()]);
    }
    for (const c of detail.competitions) {
      rows.push(["Competition Entry", c.eventName, c.competitionType || "", c.status, "", c.createdAt.toISOString()]);
    }
    for (const w of detail.walkIns) {
      rows.push(["Walk-in", w.eventName, w.collectedByName ? `Collected by ${w.collectedByName}` : "", "", "", w.createdAt.toISOString()]);
    }
    for (const c of detail.companyData) {
      rows.push(["Company Data", c.eventName || "", c.sourceName ? `Source: ${c.sourceName}` : "", "", "", c.createdAt.toISOString()]);
    }
    rows.sort((a, b) => String(b[5]).localeCompare(String(a[5])));
    const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
    sheet["!cols"] = header.map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(workbook, sheet, "Activity");
  } else {
    if (detail.bookings.length) {
      const header = ["Event Name", "Event Code", "Ticket Type", "Quantity", "Amount (Rs.)", "Status", "Booked At", "Paid At"];
      const rows = detail.bookings.map((b) => [
        b.eventName,
        b.eventCode,
        b.ticketTypeName,
        b.quantity,
        rupees(b.totalPaise),
        b.status,
        b.createdAt.toISOString(),
        b.paidAt ? b.paidAt.toISOString() : "",
      ]);
      const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
      sheet["!cols"] = header.map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(workbook, sheet, "Bookings");
    }
    if (detail.competitions.length) {
      const header = ["Event Name", "Event Code", "Type", "Status", "Entered At"];
      const rows = detail.competitions.map((c) => [c.eventName, c.eventCode, c.competitionType || "", c.status, c.createdAt.toISOString()]);
      const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
      sheet["!cols"] = header.map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(workbook, sheet, "Competitions");
    }
    if (detail.walkIns.length) {
      const header = ["Event Name", "Event Code", "Notes", "Collected By", "Date"];
      const rows = detail.walkIns.map((w) => [w.eventName, w.eventCode, w.notes || "", w.collectedByName || "", w.createdAt.toISOString()]);
      const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
      sheet["!cols"] = header.map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(workbook, sheet, "Walk-ins");
    }
    if (detail.companyData.length) {
      const header = ["Event Name", "Source Name", "Notes", "Date"];
      const rows = detail.companyData.map((c) => [c.eventName || "", c.sourceName || "", c.notes || "", c.createdAt.toISOString()]);
      const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
      sheet["!cols"] = header.map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(workbook, sheet, "Company Data");
    }
    // getCustomerActivityDetail() already returns null (handled above, 404)
    // when every bucket is empty, so at least one sheet always exists here.
  }

  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });
  const contentType = format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
