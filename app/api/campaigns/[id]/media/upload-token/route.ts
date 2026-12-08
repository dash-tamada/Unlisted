import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { resolveActor, requireOrganizationAccess, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

// 5MB — the size the business asked event-facing images to support. Kept
// as its own constant (rather than reusing media/route.ts's 60MB
// MAX_SIZE_BYTES.media) because that 60MB number was never actually
// reachable for these kinds in the first place — see the doc comment
// below for why — so there's no reason to pretend this shares a ceiling
// with the still-server-routed kinds (start/landing/logo/wheel/music).
const EVENT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Issues short-lived client upload tokens for the event-facing image kinds
 * (the events image, spotlight image, event details banner, event booking
 * banner) so the browser can PUT the file straight to Vercel Blob instead
 * of routing it through app/api/campaigns/[id]/media/route.ts's POST.
 *
 * Why this exists: like app/api/advertisements/upload/route.ts (see its
 * own doc comment for the full explanation), any app/api/** route handler
 * has a hard ~4.5MB request body limit enforced by Vercel itself, before
 * our code ever runs. The old path declared a generous 60MB
 * MAX_SIZE_BYTES.media check in media/route.ts, but that check was never
 * actually reachable above roughly 4MB — Vercel's platform limit rejected
 * the request first, as a generic 413 our code never got a chance to turn
 * into a friendly error. That's what customers were hitting well under
 * the 5MB these kinds are supposed to support (reported as "restricted to
 * 1MB" — in practice the real ceiling floats a bit below 4.5MB depending
 * on request overhead, which is consistent with what was seen). Uploading
 * directly to Blob sidesteps the limit entirely, since the file never
 * passes through this function's body — only this small JSON token
 * exchange does.
 *
 * Once the browser finishes the direct upload, it calls this campaign's
 * media route with PATCH ({ kind, url }) to persist the URL onto the
 * Campaign row — see MediaUploadStep.tsx and the PATCH handler in
 * ../route.ts. No onUploadCompleted DB write here, same reasoning as
 * advertisements/upload/route.ts: Blob's completion webhook isn't
 * reachable from a local dev server anyway.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.kind === "staff") {
    if (!hasCapability(actor, CAPABILITIES.MANAGE_EVENTS)) {
      return NextResponse.json({ error: "You don't have permission to edit events." }, { status: 403 });
    }
    if (!(await requireOrganizationAccess(actor, params.id))) {
      return NextResponse.json({ error: "You don't have access to that event." }, { status: 403 });
    }
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        // Scoped to this campaign's own path prefix so a token issued here
        // can't be used to write into another event's media — same
        // isolation boundary lib/upload.ts#saveCampaignMedia already
        // establishes by convention for the server-routed kinds, just
        // enforced here since the browser picks the pathname directly for
        // a client upload.
        if (!pathname.startsWith(`campaigns/${params.id}/`)) {
          throw new Error("Invalid upload path for this event.");
        }
        return {
          allowedContentTypes: ACCEPTED_IMAGE_TYPES,
          addRandomSuffix: false,
          maximumSizeInBytes: EVENT_IMAGE_MAX_BYTES,
        };
      },
      onUploadCompleted: async () => {
        // Intentionally empty — see doc comment above.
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
