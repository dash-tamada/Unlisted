import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { format as formatDate } from "date-fns";

type CustomFieldDef = { id: string; label: string; required?: boolean };

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.EXPORT_DATA);
  if ("error" in auth) return auth.error;

  const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const walkIns = await prisma.walkIn.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
  });

  const customFieldDefs: CustomFieldDef[] = Array.isArray(campaign.walkInCustomFields)
    ? (campaign.walkInCustomFields as unknown as CustomFieldDef[])
    : [];

  const headers = [
    "Full Name",
    "Mobile Number",
    ...customFieldDefs.map((f) => f.label),
    "Notes",
    "Collected By",
    "Collected Date",
    "Collected Time",
  ];
  const rows = walkIns.map((w) => {
    const custom = (w.customFields as Record<string, string> | null) || {};
    return [
      w.fullName,
      w.mobile,
      ...customFieldDefs.map((f) => custom[f.id] || ""),
      w.notes || "",
      w.collectedByName || "",
      formatDate(w.createdAt, "yyyy-MM-dd"),
      formatDate(w.createdAt, "HH:mm:ss"),
    ];
  });

  const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Walk-ins", format);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${campaign.code}-walkins.${extension}"`,
    },
  });
}
