import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { saveActivityFormMedia } from "@/lib/upload";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

const MAX_SIZE_BYTES = 60 * 1024 * 1024;

// Background images for the one registration form. Separate from the
// campaign media route because this form belongs to no campaign — there is
// no id to scope the blob path to. Returns the URL only; the builder saves
// it alongside the rest of the form.
export async function POST(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const kind = formData.get("kind");
  const file = formData.get("file");

  if (kind !== "activityBgWeb" && kind !== "activityBgMobile" && kind !== "activityLogo") {
    return NextResponse.json({ error: "Invalid upload kind" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return NextResponse.json({ error: "The image must be a JPG, PNG, or JPEG file." }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "File must be under 60MB." }, { status: 400 });
  }

  try {
    const url = await saveActivityFormMedia(kind, file);
    return NextResponse.json({ url });
  } catch (err) {
    console.error("Activity form media upload failed:", err);
    const message = err instanceof Error ? err.message : "Unknown upload error";
    return NextResponse.json({ error: `Upload failed: ${message}` }, { status: 500 });
  }
}
