import { NextRequest, NextResponse } from "next/server";
import { authorizeCapability, CAPABILITIES } from "@/lib/permissions";
import { saveBroadcastMedia } from "@/lib/upload";

const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png"];
const MAX_BYTES = 5 * 1024 * 1024; // 5MB — plenty for a WhatsApp header image, which Meta itself compresses/resizes on delivery

/** Uploads the optional header image for a Campaign broadcast — "with image
 *  option" — before the broadcast itself is created/sent, same ordering as
 *  every other media-then-record flow in this app (e.g. Advertisement
 *  banners). Returns the public URL to pass back as `imageUrl` on the
 *  POST /api/admin/broadcasts create-and-send call. */
export async function POST(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    return NextResponse.json({ error: "Image must be JPG or PNG." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image must be 5MB or smaller." }, { status: 400 });
  }

  try {
    const url = await saveBroadcastMedia(file);
    return NextResponse.json({ url });
  } catch (err) {
    console.error("[broadcasts/upload-image] failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not upload the image — please try again." }, { status: 500 });
  }
}
