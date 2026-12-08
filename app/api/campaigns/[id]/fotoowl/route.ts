import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, broadcastOrganizationScope, CAPABILITIES } from "@/lib/permissions";
import { FotoOwlError, fotoowlConfigured, getFotoowlGallery, listFotoowlGalleries } from "@/lib/fotoowl";
import { connectFotoowlGallery, ensureFotoowlGallery } from "@/lib/fotoowl-sync";
import { hasSameRequestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;
  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { fotoowlEventId: true, startDate: true, endDate: true, fotoowlSyncStatus: true, fotoowlSyncError: true } });
  if (!campaign) return reply({ error: "Event not found." }, 404);
  const canLink = !broadcastOrganizationScope(auth.actor).restricted;
  const page = Math.min(1000, Math.max(0, Number(req.nextUrl.searchParams.get("page")) || 0));
  try {
    const galleries = canLink && fotoowlConfigured() ? await listFotoowlGalleries(Math.floor(page), (req.nextUrl.searchParams.get("search") || "").slice(0, 100)) : [];
    return reply({ ...campaign, configured: fotoowlConfigured(), canLink, galleries, hasMore: galleries.length === 20 });
  } catch (error) {
    return reply({ ...campaign, configured: fotoowlConfigured(), canLink, galleries: [], error: error instanceof FotoOwlError ? error.message : "Could not load FotoOwl galleries." }, 502);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;
  // The credential sees every organiser's FotoOwl galleries. Only platform
  // admins may assign one; partners cannot substitute another organiser's ID.
  if (broadcastOrganizationScope(auth.actor).restricted) return reply({ error: "A platform admin must link the FotoOwl gallery." }, 403);
  if (!hasSameRequestOrigin(req)) return reply({ error: "Invalid origin." }, 403);
  const parsed = z.object({ eventId: z.number().int().positive().max(2147483647).nullable() }).strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Choose a FotoOwl gallery or disable photo search." }, 400);
  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { endDate: true, fotoowlEventId: true } });
  if (!campaign) return reply({ error: "Event not found." }, 404);
  if (parsed.data.eventId && !campaign.endDate) return reply({ error: "Set the event end time in Details before enabling photo search." }, 400);
  try {
    if (parsed.data.eventId) await getFotoowlGallery(parsed.data.eventId);
    await connectFotoowlGallery(params.id, parsed.data.eventId);
    return reply({ success: true, eventId: parsed.data.eventId });
  } catch (error) { return reply({ error: error instanceof FotoOwlError ? error.message : "Could not save the gallery." }, error instanceof FotoOwlError ? error.status : 500); }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;
  if (broadcastOrganizationScope(auth.actor).restricted) return reply({ error: "A platform admin must create the FotoOwl gallery." }, 403);
  if (!hasSameRequestOrigin(req)) return reply({ error: "Invalid origin." }, 403);
  if (!fotoowlConfigured()) return reply({ error: "Configure the FotoOwl API key first." }, 503);
  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign || campaign.deletedAt || campaign.cancelledAt || campaign.standaloneActivity) return reply({ error: "Event not available." }, 404);
  if (campaign.fotoowlEventId) return reply({ eventId: campaign.fotoowlEventId });
  if (!campaign.startDate) return reply({ error: "Save the event start time in Details first." }, 400);
  if (["REVIEW", "CREATING"].includes(campaign.fotoowlSyncStatus)) return reply({ error: campaign.fotoowlSyncError || "Gallery creation is in progress. Refresh shortly." }, 409);
  try {
    await prisma.campaign.updateMany({ where: { id: campaign.id, fotoowlEventId: null, fotoowlSyncStatus: "NONE" }, data: { fotoowlSyncStatus: "QUEUED" } });
    await ensureFotoowlGallery(campaign.id);
    const updated = await prisma.campaign.findUnique({ where: { id: campaign.id } });
    if (!updated?.fotoowlEventId) return reply({ error: updated?.fotoowlSyncError || "Your gallery is queued. Refresh shortly." }, 409);
    return reply({ eventId: updated.fotoowlEventId });
  } catch (error) { return reply({ error: error instanceof FotoOwlError ? error.message : "Could not connect the new gallery. Run Sync now before retrying." }, 500); }
}
