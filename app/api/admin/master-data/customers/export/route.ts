import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import { EXPORT_ROW_CAP, parseDateRange, parseEventSourceFilter, parseSearchQuery } from "@/lib/master-data";
import { buildCustomerMasterRows, filterAndSortCustomerMasterRows } from "@/lib/customer-master";
import { prismaErrorResponse } from "@/lib/prisma-error";

/**
 * Customer Master export — same XLSX.utils.aoa_to_sheet + XLSX.write +
 * toResponseBody() pattern as the other three Master Data exports, and the
 * exact same buildCustomerMasterRows()/filterAndSortCustomerMasterRows() as
 * the list route so the file can never disagree with what's on screen.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const eventSource = parseEventSourceFilter(searchParams.get("eventSource"));
  const organizationId = searchParams.get("organizationId");
  const campaignId = searchParams.get("campaignId");
  const dateRange = parseDateRange(searchParams);
  const q = parseSearchQuery(searchParams);
  const sort = searchParams.get("sort") === "active" ? "active" : "recent";
  const sourceName = searchParams.get("sourceName");
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  let allRows;
  try {
    allRows = await buildCustomerMasterRows({ eventSource, organizationId, campaignId, dateRange, sourceName });
  } catch (err) {
    return prismaErrorResponse(err, "Could not build the customer export.");
  }
  const rows = filterAndSortCustomerMasterRows(allRows, { q, sort });

  if (rows.length > EXPORT_ROW_CAP) {
    return NextResponse.json(
      {
        error: `This export would include ${rows.length.toLocaleString()} customers, over the ${EXPORT_ROW_CAP.toLocaleString()}-row export limit. Narrow your filters (date range or event) and try again.`,
      },
      { status: 422 }
    );
  }

  const header = [
    "Mobile",
    "Name",
    "Email",
    "Bookings",
    "Competition Entries",
    "Walk-ins",
    "Company Data",
    "Source Name",
    "Total Activity",
    "Distinct Events",
    "First Seen",
    "Last Activity",
  ];
  const dataRows = rows.map((r) => [
    r.mobile,
    r.name,
    r.email || "",
    r.bookingsCount,
    r.competitionsCount,
    r.walkInsCount,
    r.companyDataCount,
    r.companyDataSourceName || "",
    r.totalActivity,
    r.distinctEvents,
    r.firstSeenAt.toISOString(),
    r.lastActivityAt.toISOString(),
  ]);

  const sheet = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  sheet["!cols"] = header.map(() => ({ wch: 20 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Customer Master");
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });

  const contentType =
    format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="customer-master-export.${format}"`,
    },
  });
}
