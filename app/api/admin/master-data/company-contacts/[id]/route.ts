import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { prismaErrorResponse } from "@/lib/prisma-error";

/**
 * Edits one imported company contact.
 *
 * Unlike Customer Master — which writes an override keyed on the mobile,
 * because its rows are derived from several tables and have no single record
 * to edit — a company contact IS a row. So a name typed here is written
 * straight to it, which also means it flows into Customer Master's derived
 * name on the next load.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (typeof body?.name !== "string") {
    return NextResponse.json({ error: "A name is required." }, { status: 400 });
  }
  const name = body.name.trim();
  if (name.length > 80) return NextResponse.json({ error: "Name is too long." }, { status: 400 });

  try {
    const updated = await prisma.companyContact.update({
      where: { id: params.id },
      data: { fullName: name },
      select: { id: true, fullName: true },
    });
    return NextResponse.json({ contact: updated });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save this name.");
  }
}
