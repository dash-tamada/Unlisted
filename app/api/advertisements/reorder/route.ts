import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/** Swaps the `order` of two ads — used by the admin page's up/down reorder
 *  buttons, one swap per click rather than persisting a whole reordered
 *  list every time. */
export async function POST(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const aId = typeof body?.aId === "string" ? body.aId : null;
  const bId = typeof body?.bId === "string" ? body.bId : null;
  if (!aId || !bId) {
    return NextResponse.json({ error: "Two advertisement ids are required." }, { status: 400 });
  }

  const [a, b] = await Promise.all([
    prisma.advertisement.findUnique({ where: { id: aId } }),
    prisma.advertisement.findUnique({ where: { id: bId } }),
  ]);
  if (!a || !b) return NextResponse.json({ error: "Advertisement not found" }, { status: 404 });

  await prisma.$transaction([
    prisma.advertisement.update({ where: { id: a.id }, data: { order: b.order } }),
    prisma.advertisement.update({ where: { id: b.id }, data: { order: a.order } }),
  ]);

  return NextResponse.json({ success: true });
}
