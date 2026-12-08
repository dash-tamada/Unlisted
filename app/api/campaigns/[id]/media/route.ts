import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor, requireOrganizationAccess, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { saveCampaignMedia } from "@/lib/upload";
import { ACCEPTED_AUDIO_TYPES, ACCEPTED_IMAGE_TYPES, ACCEPTED_VIDEO_TYPES } from "@/lib/validators";

const MAX_SIZE_BYTES = {
  media: 60 * 1024 * 1024, // 60MB for image/video
  music: 15 * 1024 * 1024, // 15MB for mp3
};

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  // Previously a bare requireAdminSession() check with NO org-scoping at
  // all — since that function now also accepts Event Partner/Partner Admin
  // sessions (so they can reach /admin), this let any partner upload/
  // overwrite banner, logo, or music media on ANY campaign ID on the
  // platform, including other partners' events. Matches the auth block
  // already used by this campaign's own PATCH handler in ../route.ts.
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

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const formData = await req.formData();
  const kind = formData.get("kind");
  const file = formData.get("file");

  if (
    kind !== "start" &&
    kind !== "landing" &&
    kind !== "music" &&
    kind !== "logo" &&
    kind !== "wheel" &&
    kind !== "eventBanner" &&
    kind !== "spotlightImage" &&
    kind !== "eventDetailBanner" &&
    kind !== "eventBookingBanner" &&
    kind !== "activityBgWeb" &&
    kind !== "activityBgMobile"
  ) {
    return NextResponse.json({ error: "Invalid upload kind" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (kind === "music") {
    if (!ACCEPTED_AUDIO_TYPES.includes(file.type)) {
      return NextResponse.json({ error: "Background music must be an MP3 file." }, { status: 400 });
    }
    if (file.size > MAX_SIZE_BYTES.music) {
      return NextResponse.json({ error: "Music file must be under 15MB." }, { status: 400 });
    }
  } else if (
    kind === "logo" ||
    kind === "wheel" ||
    kind === "eventBanner" ||
    kind === "spotlightImage" ||
    kind === "eventDetailBanner" ||
    kind === "eventBookingBanner" ||
    kind === "activityBgWeb" ||
    kind === "activityBgMobile"
  ) {
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          error: `${kind === "activityBgWeb" || kind === "activityBgMobile" ? "The background image" : kind === "wheel" ? "The wheel graphic" : kind === "eventBanner" ? "The events image" : kind === "spotlightImage" ? "The spotlight image" : kind === "eventDetailBanner" ? "The event details banner" : "Logo"} must be a JPG, PNG, or JPEG image.`,
        },
        { status: 400 }
      );
    }
    if (file.size > MAX_SIZE_BYTES.media) {
      return NextResponse.json({ error: "File must be under 60MB." }, { status: 400 });
    }
  } else {
    const isImage = ACCEPTED_IMAGE_TYPES.includes(file.type);
    const isVideo = ACCEPTED_VIDEO_TYPES.includes(file.type);
    if (!isImage && !isVideo) {
      return NextResponse.json(
        { error: "File must be JPG, PNG, JPEG, or MP4." },
        { status: 400 }
      );
    }
    if (file.size > MAX_SIZE_BYTES.media) {
      return NextResponse.json({ error: "File must be under 60MB." }, { status: 400 });
    }
  }

  let url: string;
  try {
    url = await saveCampaignMedia(params.id, kind, file);
  } catch (err) {
    console.error("Media upload failed:", err);
    const message = err instanceof Error ? err.message : "Unknown upload error";
    return NextResponse.json({ error: `Upload failed: ${message}` }, { status: 500 });
  }

  const mediaType = ACCEPTED_VIDEO_TYPES.includes(file.type) ? "VIDEO" : "IMAGE";

  // The activity background images live inside Campaign.activityFormConfig
  // (a JSON blob), not in a column of their own — so this route just hands
  // the URL back and the builder saves it with the rest of the form.
  if (kind === "activityBgWeb" || kind === "activityBgMobile") {
    return NextResponse.json({ url });
  }

  const data: Record<string, unknown> = {};
  if (kind === "start") {
    data.startMediaUrl = url;
    data.startMediaType = mediaType;
  } else if (kind === "landing") {
    data.landingMediaUrl = url;
    data.landingMediaType = mediaType;
  } else if (kind === "logo") {
    data.logoUrl = url;
  } else if (kind === "wheel") {
    data.wheelImageUrl = url;
  } else if (kind === "eventBanner") {
    data.eventBannerUrl = url;
  } else if (kind === "spotlightImage") {
    data.spotlightImageUrl = url;
  } else if (kind === "eventDetailBanner") {
    data.eventDetailBannerUrl = url;
  } else if (kind === "eventBookingBanner") {
    data.eventBookingBannerUrl = url;
  } else {
    data.musicUrl = url;
  }

  const updated = await prisma.campaign.update({ where: { id: params.id }, data });

  return NextResponse.json({ url, campaign: updated });
}

// Kinds that upload straight to Blob from the browser (see
// ./upload-token/route.ts) instead of routing the file through the POST
// handler above — PATCH is how the client tells this route "here's the URL
// Blob gave me, save it," once the direct upload has already finished.
// Deliberately a narrower list than POST accepts: start/landing/logo/wheel/
// music still go through the old server-body path, so PATCH shouldn't
// silently become a way to set those without ever validating a file went
// through it.
const CLIENT_UPLOAD_KINDS = ["eventBanner", "spotlightImage", "eventDetailBanner", "eventBookingBanner"] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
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

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const kind = body?.kind;
  const url = body?.url;

  if (!(CLIENT_UPLOAD_KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json({ error: "Invalid upload kind" }, { status: 400 });
  }
  if (typeof url !== "string" || !url) {
    return NextResponse.json({ error: "Missing upload URL" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (kind === "eventBanner") data.eventBannerUrl = url;
  else if (kind === "spotlightImage") data.spotlightImageUrl = url;
  else if (kind === "eventDetailBanner") data.eventDetailBannerUrl = url;
  else if (kind === "eventBookingBanner") data.eventBookingBannerUrl = url;

  const updated = await prisma.campaign.update({ where: { id: params.id }, data });

  return NextResponse.json({ url, campaign: updated });
}
