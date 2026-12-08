import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { parseCompanyContactImportWorkbook } from "@/lib/company-contact-import";

/**
 * Bulk-imports a general-purpose company contact list (Excel/CSV) into
 * CompanyContact — the "Company Data" option in the Master Data Walk-ins
 * tab's import panel. Unlike the regular Walk-ins import
 * (app/api/admin/master-data/walkins/import/route.ts), this does NOT take
 * a campaignId: CompanyContact has no Campaign relation at all, so rows
 * here aren't scoped to one event — each row can optionally carry its own
 * free-text Event Name instead.
 *
 * `sourceName` records where the list originally came from (e.g. "Old Paper
 * Register", "Instagram DMs") — a single value typed into the panel for the
 * whole file, required by the panel (and enforced again here, since this
 * route can be called directly), with an optional per-row "Source Name"
 * column in the sheet (r.sourceName) overriding it row by row.
 */
export async function POST(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file");
  const sourceNameRaw = formData.get("sourceName");
  const batchSourceName = typeof sourceNameRaw === "string" && sourceNameRaw.trim() ? sourceNameRaw.trim() : null;
  if (!batchSourceName) {
    return NextResponse.json({ error: "Enter a Source Name for this Company Data import." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const allowedExt = [".xlsx", ".csv", ".xls"];
  const lowerName = file.name.toLowerCase();
  if (!allowedExt.some((ext) => lowerName.endsWith(ext))) {
    return NextResponse.json({ error: "File must be .xlsx or .csv" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = parseCompanyContactImportWorkbook(buffer);
  if (!result.success) {
    return NextResponse.json({ error: "Validation failed", details: result.errors }, { status: 422 });
  }

  const adminLabel = session.user.name ? `Bulk Import (${session.user.name})` : "Bulk Import";

  await prisma.companyContact.createMany({
    data: result.rows.map((r) => ({
      fullName: r.fullName,
      mobile: r.mobile,
      age: r.age,
      gender: r.gender,
      eventName: r.eventName,
      sourceName: r.sourceName || batchSourceName,
      importedByName: adminLabel,
      ...(r.createdAt ? { createdAt: r.createdAt } : {}),
    })),
  });

  return NextResponse.json({ success: true, count: result.rows.length });
}
