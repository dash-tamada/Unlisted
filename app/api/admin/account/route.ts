import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const adminId = (session.user as { id?: string }).id;
  if (!adminId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = await prisma.admin.findUnique({ where: { id: adminId } });
  if (!admin) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newEmail = typeof body.newEmail === "string" ? body.newEmail.trim().toLowerCase() : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword) {
    return NextResponse.json({ error: "Enter your current password to confirm this change." }, { status: 400 });
  }

  const validPassword = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!validPassword) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 401 });
  }

  const data: { email?: string; passwordHash?: string } = {};

  if (newEmail && newEmail !== admin.email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    const existing = await prisma.admin.findUnique({ where: { email: newEmail } });
    if (existing && existing.id !== admin.id) {
      return NextResponse.json({ error: "That email is already in use." }, { status: 409 });
    }
    data.email = newEmail;
  }

  if (newPassword) {
    if (newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
    }
    data.passwordHash = await bcrypt.hash(newPassword, 12);
  }

  if (!data.email && !data.passwordHash) {
    return NextResponse.json({ error: "Enter a new email or password to update." }, { status: 400 });
  }

  await prisma.admin.update({ where: { id: admin.id }, data });

  return NextResponse.json({ success: true });
}
