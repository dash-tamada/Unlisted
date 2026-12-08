import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor } from "@/lib/permissions";
import { generateQrPngBuffer } from "@/lib/qrcode";
import { registrationFormPublicUrl } from "@/lib/activity-form";
import { toResponseBody } from "@/lib/binary-response";

// PNG QR encoding the form's public link — the thing that goes on a standee.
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
  }

  const buffer = await generateQrPngBuffer(registrationFormPublicUrl(form.code));
  const download = req.nextUrl.searchParams.get("download");

  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "image/png",
      ...(download ? { "Content-Disposition": `attachment; filename="${form.code}-qrcode.png"` } : {}),
      "Cache-Control": "no-store",
    },
  });
}
