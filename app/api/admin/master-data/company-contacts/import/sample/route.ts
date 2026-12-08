import { NextResponse } from "next/server";
import { buildCompanyContactSampleTemplateBuffer } from "@/lib/company-contact-import";
import { toResponseBody } from "@/lib/binary-response";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/** Downloadable blank template for the "Company Data" bulk import. GO-22:
 *  gated like the rest of the platform-admin-only master-data routes — it
 *  sits under /api/admin and should not be world-readable. */
export async function GET() {
  if (!(await requirePlatformAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const buffer = buildCompanyContactSampleTemplateBuffer();
  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="company-data-import-template.xlsx"',
    },
  });
}
