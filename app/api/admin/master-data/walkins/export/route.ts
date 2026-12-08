import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import { EXPORT_ROW_CAP, buildWalkInsWhere, campaignSourceSelect, deriveEventSource, eventSourceLabel } from "@/lib/master-data";

/** Walk-ins export — same XLSX.utils.aoa_to_sheet + XLSX.write +
 *  toResponseBody() pattern, and the same buildWalkInsWhere() as the list
 *  route, as the other three Master Data exports. */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildWalkInsWhere(searchParams);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const total = await prisma.walkIn.count({ where });
  if (total > EXPORT_ROW_CAP) {
    return NextResponse.json(
      {
        error: `This export would include ${total.toLocaleString()} walk-ins, over the ${EXPORT_ROW_CAP.toLocaleString()}-row export limit. Narrow your filters (date range or event) and try again.`,
      },
      { status: 422 }
    );
  }

  const walkIns = await prisma.walkIn.findMany({
    where,
    orderBy: { createdAt: "asc" },
    include: { campaign: { select: campaignSourceSelect() } },
  });

  const header = ["Event", "Event Source", "Full Name", "Mobile", "Notes", "Collected By", "Collected At"];
  const dataRows = walkIns.map((w) => {
    const source = deriveEventSource(w.campaign);
    return [
      w.campaign.name,
      eventSourceLabel(source),
      w.fullName,
      w.mobile,
      w.notes || "",
      w.collectedByName || "",
      w.createdAt.toISOString(),
    ];
  });

  const sheet = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  sheet["!cols"] = header.map(() => ({ wch: 22 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Walk-ins");
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });

  const contentType =
    format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="walk-ins-export.${format}"`,
    },
  });
}
