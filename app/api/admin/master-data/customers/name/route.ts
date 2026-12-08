import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { normalizeImportedMobile } from "@/lib/validators";

/**
 * Sets (or clears) the admin-typed name for one Customer Master row.
 *
 * Writes to CustomerProfile, keyed on the mobile — the same key Customer
 * Master groups on. The underlying Order/Participant/WalkIn/CompanyContact
 * rows are deliberately left alone: those are records of what happened, and
 * naming a contact shouldn't rewrite history. Clearing the name here just
 * falls back to whatever the activity rows carry.
 */
export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const rawMobile = typeof body?.mobile === "string" ? body.mobile : "";
  const check = normalizeImportedMobile(rawMobile);
  if (!check.valid) return NextResponse.json({ error: "A valid mobile number is required." }, { status: 400 });

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name.length > 80) return NextResponse.json({ error: "Name is too long." }, { status: 400 });

  try {
    if (!name) {
      // Clearing falls back to the derived name rather than storing "".
      await prisma.customerProfile.deleteMany({ where: { mobile: check.value } });
      return NextResponse.json({ ok: true, name: null });
    }

    await prisma.customerProfile.upsert({
      where: { mobile: check.value },
      create: { mobile: check.value, name, updatedBy: session.user?.name ?? null },
      update: { name, updatedBy: session.user?.name ?? null },
    });
    return NextResponse.json({ ok: true, name });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save this name.");
  }
}
