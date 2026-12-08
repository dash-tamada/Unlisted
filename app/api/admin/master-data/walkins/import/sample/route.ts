import { NextResponse } from "next/server";
import { buildWalkInSampleTemplateBuffer } from "@/lib/walkin-import";
import { toResponseBody } from "@/lib/binary-response";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/** Downloadable blank template for the Walk-ins bulk import (no real data in
 *  it, just column headers + two example rows). GO-22: gated like the rest of
 *  the platform-admin-only master-data routes — it sits under /api/admin and
 *  should not be world-readable. */
export async function GET() {
  if (!(await requirePlatformAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const buffer = buildWalkInSampleTemplateBuffer();
  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="walk-ins-import-template.xlsx"',
    },
  });
}
