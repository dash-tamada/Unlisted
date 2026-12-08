import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { saveCampaignMedia } from "@/lib/upload";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

const MAX_SIZE_BYTES = 15 * 1024 * 1024; // 15MB per photo — see the branch below for why this ceiling is largely aspirational for the file-upload path.

/** Event Photos — a gallery an admin fills in after an event wraps up,
 *  shown on the public event details page in place of the Book/Register
 *  Now CTA once the event is past. Unlike the other media kinds (banner,
 *  logo, etc.) this is a list, not a single scalar field on Campaign, so it
 *  gets its own small CRUD surface instead of going through the generic
 *  /media route. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const photos = await prisma.eventPhoto.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ photos });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const contentType = req.headers.get("content-type") || "";

  let url: string;

  if (contentType.includes("application/json")) {
    // The browser already uploaded straight to Blob via
    // ./upload-token/route.ts (see EventPhotosPanel.tsx) — this branch just
    // persists the resulting URL as an EventPhoto row. Skips the
    // file-type/size checks below since the upload token already enforced
    // both (allowedContentTypes + maximumSizeInBytes) before Blob accepted
    // the file.
    const body = await req.json().catch(() => null);
    if (typeof body?.url !== "string" || !body.url) {
      return NextResponse.json({ error: "Missing upload URL" }, { status: 400 });
    }
    url = body.url;
  } else {
    // Legacy path: the raw file routed through this function's own request
    // body. Kept for now, but note the declared 15MB MAX_SIZE_BYTES below
    // was never actually reachable above roughly 4MB in production —
    // Vercel's platform-level ~4.5MB request body limit rejects anything
    // past that before this code even runs, as a generic error our own
    // "must be under 15MB" message never gets a chance to explain. That's
    // exactly what customers were hitting well under the 5MB these photos
    // are meant to support (reported as "restricted to 1MB"). New uploads
    // from EventPhotosPanel.tsx go through the JSON branch above instead,
    // which sidesteps the limit entirely — see
    // app/api/campaigns/[id]/photos/upload-token/route.ts.
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      return NextResponse.json({ error: "Photos must be a JPG, PNG, or JPEG image." }, { status: 400 });
    }
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json({ error: "Each photo must be under 15MB." }, { status: 400 });
    }

    try {
      url = await saveCampaignMedia(params.id, "eventPhoto", file);
    } catch (err) {
      console.error("Event photo upload failed:", err);
      const message = err instanceof Error ? err.message : "Unknown upload error";
      return NextResponse.json({ error: `Upload failed: ${message}` }, { status: 500 });
    }
  }

  const photo = await prisma.eventPhoto.create({ data: { campaignId: params.id, url } });
  return NextResponse.json({ photo }, { status: 201 });
}
