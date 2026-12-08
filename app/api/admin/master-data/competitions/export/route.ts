import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { toResponseBody } from "@/lib/binary-response";
import {
  COMPETITION_CREATED_BY,
  EXPORT_ROW_CAP,
  buildCompetitionsWhere,
  campaignSourceSelect,
  deriveEventSource,
  eventSourceLabel,
} from "@/lib/master-data";

/**
 * Competitions tab export — same XLSX.utils.aoa_to_sheet + XLSX.write +
 * toResponseBody() pattern as the Bookings export
 * (app/api/admin/master-data/bookings/export/route.ts), and the exact same
 * buildCompetitionsWhere() as the list route so the file can never disagree
 * with what's on screen for the same filters.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildCompetitionsWhere(searchParams);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const total = await prisma.attempt.count({ where });
  if (total > EXPORT_ROW_CAP) {
    return NextResponse.json(
      {
        error: `This export would include ${total.toLocaleString()} entries, over the ${EXPORT_ROW_CAP.toLocaleString()}-row export limit. Narrow your filters (date range, event, or status) and try again.`,
      },
      { status: 422 }
    );
  }

  const attempts = await prisma.attempt.findMany({
    where,
    orderBy: { startedAt: "desc" },
    include: {
      participant: { include: { campaign: { select: campaignSourceSelect() } } },
    },
  });

  const header = [
    "Entry ID",
    "Event",
    "Event Source",
    "Competition Type",
    "Participant Name",
    "Mobile",
    "Status",
    "Score",
    "Percentage",
    "Correct",
    "Incorrect",
    "Reward Won",
    "Entered At",
    "Completed At",
    "Created By",
  ];
  const rows = attempts.map((a) => {
    const campaign = a.participant.campaign;
    const source = deriveEventSource(campaign);
    return [
      a.id,
      campaign.name,
      eventSourceLabel(source),
      campaign.type === "SPIN_WHEEL" ? "Spin Wheel" : "Quiz",
      a.participant.fullName,
      a.participant.mobile,
      a.status,
      a.score,
      a.percentage.toFixed(1),
      a.correctCount,
      a.incorrectCount,
      a.rewardWon || "",
      a.startedAt.toISOString(),
      a.submittedAt ? a.submittedAt.toISOString() : "",
      COMPETITION_CREATED_BY,
    ];
  });

  const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
  sheet["!cols"] = header.map(() => ({ wch: 20 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Competitions");
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });

  const contentType =
    format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="competitions-export.${format}"`,
    },
  });
}
