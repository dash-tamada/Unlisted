import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

export async function DELETE(req: NextRequest, { params }: { params: { id: string; photoId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const photo = await prisma.eventPhoto.findUnique({ where: { id: params.photoId } });
  if (!photo || photo.campaignId !== params.id) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  await prisma.eventPhoto.delete({ where: { id: params.photoId } });

  // Best-effort blob cleanup — a leftover blob is harmless clutter, so this
  // never blocks the delete from succeeding for the admin.
  try {
    await del(photo.url);
  } catch (err) {
    console.error("Event photo blob cleanup failed (non-fatal):", err);
  }

  return NextResponse.json({ success: true });
}
