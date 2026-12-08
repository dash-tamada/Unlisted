import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

// 5MB — the size the business asked event photo uploads to support. Not
// the same number as the 15MB MAX_SIZE_BYTES still declared in
// ../route.ts: that number was aspirational (see its own comment) since
// Vercel's platform request-body limit made anything much over ~4MB
// unreachable in practice. This is the real, honest ceiling now that
// uploads go straight to Blob.
const EVENT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Issues short-lived client upload tokens so an admin's browser can PUT an
 * event photo straight to Vercel Blob, instead of routing the raw file
 * through ../route.ts's POST handler.
 *
 * Why this exists: same reasoning as
 * app/api/campaigns/[id]/media/upload-token/route.ts and
 * app/api/advertisements/upload/route.ts — any app/api/** route has a hard
 * ~4.5MB request body limit enforced by Vercel itself, before our code
 * ever runs, which is what customers were actually hitting well under the
 * 15MB ../route.ts declared (reported as "restricted to 1MB"). Uploading
 * directly to Blob sidesteps the limit entirely.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        // Same path-prefix isolation as media/upload-token/route.ts — a
        // token issued for this campaign's photos can't be used to write
        // into another campaign's media.
        if (!pathname.startsWith(`campaigns/${params.id}/`)) {
          throw new Error("Invalid upload path for this event.");
        }
        return {
          allowedContentTypes: ACCEPTED_IMAGE_TYPES,
          addRandomSuffix: false,
          maximumSizeInBytes: EVENT_PHOTO_MAX_BYTES,
        };
      },
      onUploadCompleted: async () => {
        // Intentionally empty — the client creates the EventPhoto row
        // itself via a JSON POST to ../route.ts once the upload finishes
        // (see EventPhotosPanel.tsx), same reasoning as the other
        // client-upload token routes in this codebase.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not prepare the upload." },
      { status: 400 }
    );
  }
}
