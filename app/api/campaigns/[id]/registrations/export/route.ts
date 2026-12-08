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

  const registrations = await prisma.eventRegistration.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
  });

  const customFieldDefs: CustomFieldDef[] = Array.isArray(campaign.eventCustomFields)
    ? (campaign.eventCustomFields as unknown as CustomFieldDef[])
    : [];

  const STATUS_LABELS: Record<string, string> = {
    PENDING: "Pending",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    CHECKED_IN: "Checked In",
  };

  const headers = [
    "Full Name",
    "Mobile Number",
    "Corporate Email",
    "LinkedIn",
    ...(campaign.eventAgeFieldEnabled ? ["Age"] : []),
    ...customFieldDefs.map((f) => f.label),
    "Unique Code",
    "Status",
    "Registered Date",
    "Registered Time",
    "Approved By",
    "Checked-in At",
    "Checked-in By",
  ];

  const rows = registrations.map((r) => {
    const custom = (r.customFields as Record<string, string> | null) || {};
    return [
      r.fullName,
      r.mobile,
      r.corporateEmail || "",
      r.linkedinUrl || "",
      ...(campaign.eventAgeFieldEnabled ? [r.age ?? ""] : []),
      ...customFieldDefs.map((f) => custom[f.id] || ""),
      r.status === "PENDING" || r.status === "REJECTED" ? "" : r.uniqueCode,
      STATUS_LABELS[r.status] || r.status,
      formatDate(r.createdAt, "yyyy-MM-dd"),
      formatDate(r.createdAt, "HH:mm:ss"),
      r.approvedByName || "",
      r.checkedInAt ? formatDate(r.checkedInAt, "yyyy-MM-dd HH:mm:ss") : "",
      r.checkedInByName || "",
    ];
  });

  const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Registrations", format);

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${campaign.code}-registrations.${extension}"`,
    },
  });
}
