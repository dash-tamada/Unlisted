import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { parseWalkInImportWorkbook } from "@/lib/walkin-import";

/**
 * Bulk-imports an offline/historical walk-in guest list (Excel/CSV) into
 * WalkIn, scoped to one Event chosen by the admin doing the upload.
 *
 * Deliberately ADDITIVE, unlike the quiz questionnaire upload (lib/excel.ts
 * / app/api/campaigns/[id]/questions/route.ts), which replaces the whole
 * set — this never deletes existing rows. "Already have some data, collect
 * more in future" (the request that prompted this tab) means merging
 * historical data in alongside whatever staff have already collected live
 * at the desk, never overwriting it.
 *
 * Rows with no "Collected By" value in the sheet get a synthetic
 * `Bulk Import (<admin name>)` label (collectedByStaffId stays null, since
 * these rows have no real StaffUser behind them) — this is what lets the
 * Walk-ins list tell live desk check-ins apart from digitized history (see
 * `totalImported`/`isBulkImported` in the list route).
 *
 * No "Source Name" here — that field only exists on the "Company Data"
 * import path (app/api/admin/master-data/company-contacts/import/route.ts),
 * where the panel requires it.
 */
export async function POST(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file");
  const campaignId = formData.get("campaignId");

  if (typeof campaignId !== "string" || !campaignId) {
    return NextResponse.json({ error: "Choose which event this walk-in list belongs to." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const allowedExt = [".xlsx", ".csv", ".xls"];
  const lowerName = file.name.toLowerCase();
  if (!allowedExt.some((ext) => lowerName.endsWith(ext))) {
    return NextResponse.json({ error: "File must be .xlsx or .csv" }, { status: 400 });
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { id: true } });
  if (!campaign) {
    return NextResponse.json({ error: "That event no longer exists." }, { status: 404 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = parseWalkInImportWorkbook(buffer);
  if (!result.success) {
    return NextResponse.json({ error: "Validation failed", details: result.errors }, { status: 422 });
  }

  const adminLabel = session.user.name ? `Bulk Import (${session.user.name})` : "Bulk Import";

  await prisma.walkIn.createMany({
    data: result.rows.map((r) => ({
      campaignId,
      fullName: r.fullName,
      mobile: r.mobile,
      notes: r.notes,
      collectedByName: r.collectedByName || adminLabel,
      ...(r.createdAt ? { createdAt: r.createdAt } : {}),
    })),
  });

  return NextResponse.json({ success: true, count: result.rows.length });
}
