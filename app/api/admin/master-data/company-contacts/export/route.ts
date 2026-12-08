import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import { EXPORT_ROW_CAP, buildCompanyContactsWhere } from "@/lib/master-data";

/** Company Data export — same aoa_to_sheet + XLSX.write + toResponseBody()
 *  pattern, and the same where-builder as the list route, as the other
 *  Master Data exports. */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildCompanyContactsWhere(searchParams);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const total = await prisma.companyContact.count({ where });
  if (total > EXPORT_ROW_CAP) {
    return NextResponse.json(
      {
        error: `This export would include ${total.toLocaleString()} contacts, over the ${EXPORT_ROW_CAP.toLocaleString()}-row export limit. Narrow your filters and try again.`,
      },
      { status: 422 }
    );
  }

  const contacts = await prisma.companyContact.findMany({ where, orderBy: { createdAt: "asc" } });

  const header = ["Full Name", "Mobile", "Age", "Gender", "Event Name", "Notes", "Source Name", "Imported By", "Imported At"];
  const dataRows = contacts.map((c) => [
    c.fullName,
    c.mobile,
    c.age ?? "",
    c.gender || "",
    c.eventName || "",
    c.notes || "",
    c.sourceName || "",
    c.importedByName || "",
    c.createdAt.toISOString(),
  ]);

  const sheet = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  sheet["!cols"] = header.map(() => ({ wch: 22 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Company Data");
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type":
        format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="company-data-export.${format}"`,
    },
  });
}
