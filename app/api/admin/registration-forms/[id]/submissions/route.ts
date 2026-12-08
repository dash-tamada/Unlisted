import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { resolveActor, hasCapability, CAPABILITIES } from "@/lib/permissions";
import { normalizeActivityFormConfig } from "@/lib/activity-form";
import { buildExportBuffer, type ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";

// The collected data. One row per person who completed the form.
//
// `values` is stored keyed by field id, so the labels to read it back with
// come from the form's own config — which means a field renamed after
// collection still lines up with the answers given under its old name.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await prisma.registrationForm.findUnique({ where: { id: params.id } });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (actor.kind === "staff") {
    const orgId = actor.staffUser.organizationId;
    if (!orgId || form.organizationId !== orgId) {
      return NextResponse.json({ error: "You don't have access to that form." }, { status: 403 });
    }
    if (!hasCapability(actor, CAPABILITIES.VIEW_ATTENDEES)) {
      return NextResponse.json({ error: "You don't have permission to view submissions." }, { status: 403 });
    }
  }

  const exportFormat = req.nextUrl.searchParams.get("export");
  if (exportFormat && actor.kind === "staff" && !hasCapability(actor, CAPABILITIES.EXPORT_DATA)) {
    return NextResponse.json({ error: "You don't have permission to export submissions." }, { status: 403 });
  }

  try {
    const submissions = await prisma.registrationFormSubmission.findMany({
      where: { formId: params.id },
      orderBy: { createdAt: "desc" },
    });

    const config = normalizeActivityFormConfig(form.config);

    if (exportFormat === "csv" || exportFormat === "xlsx") {
      const headers = ["Submitted At", "Mobile", "OTP Verified", ...config.fields.map((f) => f.label || "Untitled")];
      const rows = submissions.map((s) => {
        const values = (s.values ?? {}) as Record<string, unknown>;
        return [
          `${formatDateIST(s.createdAt)} ${formatTimeIST(s.createdAt)}`,
          s.mobile,
          s.otpVerified ? "Yes" : "No",
          ...config.fields.map((f) => String(values[f.id] ?? "")),
        ];
      });

      const { buffer, contentType, extension } = buildExportBuffer(
        headers,
        rows,
        "Submissions",
        exportFormat as ExportFormat
      );
      return new NextResponse(toResponseBody(buffer), {
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `attachment; filename="${form.code}-submissions.${extension}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      fields: config.fields,
      submissions: submissions.map((s) => ({
        id: s.id,
        mobile: s.mobile,
        otpVerified: s.otpVerified,
        values: s.values,
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load submissions.");
  }
}
