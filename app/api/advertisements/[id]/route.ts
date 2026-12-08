import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { advertisementUpdateSchema } from "@/lib/validators";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = advertisementUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (typeof parsed.data.active === "boolean") data.active = parsed.data.active;
  if (parsed.data.linkUrl !== undefined) data.linkUrl = parsed.data.linkUrl || null;
  if (parsed.data.title !== undefined) data.title = parsed.data.title || null;
  if (parsed.data.placement) data.placement = parsed.data.placement;

  const advertisement = await prisma.advertisement.update({ where: { id: params.id }, data });
  return NextResponse.json({ advertisement });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const advertisement = await prisma.advertisement.findUnique({ where: { id: params.id } });
  if (!advertisement) return NextResponse.json({ error: "Advertisement not found" }, { status: 404 });

  await prisma.advertisement.delete({ where: { id: params.id } });

  try {
    await del(advertisement.imageUrl);
    if (advertisement.mobileImageUrl) await del(advertisement.mobileImageUrl);
  } catch {
    // non-fatal — an orphaned blob doesn't block the delete
  }

  return NextResponse.json({ success: true });
}
