import { put } from "@vercel/blob";
import path from "path";
import crypto from "crypto";

export type UploadKind =
  | "start"
  | "landing"
  | "music"
  | "logo"
  | "wheel"
  | "eventBanner"
  | "spotlightImage"
  | "eventDetailBanner"
  | "eventBookingBanner"
  | "activityBgWeb"
  | "activityBgMobile"
  | "activityLogo"
  | "eventPhoto";

/**
 * Persists an uploaded file to Vercel Blob under
 * campaigns/<campaignId>/<kind>-<hash>.<ext> and returns its public URL.
 * Storage is isolated per campaign by path prefix, matching the requirement
 * that media stays scoped to the campaign it was uploaded to.
 *
 * Requires a BLOB_READ_WRITE_TOKEN env var — Vercel injects this
 * automatically once a Blob store is connected to the project; for local
 * dev, copy the token from Vercel dashboard → Storage → Blob into your
 * .env file.
 */
export async function saveCampaignMedia(
  campaignId: string,
  kind: UploadKind,
  file: File
): Promise<string> {
  const ext = extensionFor(file.type, file.name);
  const hash = crypto.randomBytes(6).toString("hex");
  const pathname = `campaigns/${campaignId}/${kind}-${hash}${ext}`;

  const blob = await put(pathname, file, {
    access: "public",
    addRandomSuffix: false,
  });

  return blob.url;
}

/**
 * Persists an admin-uploaded advertisement banner to Vercel Blob under
 * advertisements/<hash>.<ext>. Not tied to a campaignId — ads are their own
 * top-level thing shown across the whole storefront homepage, not scoped
 * to one campaign.
 */
export async function saveAdvertisementMedia(file: File): Promise<string> {
  const ext = extensionFor(file.type, file.name);
  const hash = crypto.randomBytes(6).toString("hex");
  const pathname = `advertisements/${hash}${ext}`;

  const blob = await put(pathname, file, {
    access: "public",
    addRandomSuffix: false,
  });

  return blob.url;
}

/**
 * Persists a Campaign (WhatsApp broadcast) header image under
 * broadcasts/<hash>.<ext> — not tied to a campaignId (an event's own id):
 * a broadcast promotes an event but isn't stored under it, and the image is
 * uploaded before the WhatsAppBroadcast row even exists (the compose flow
 * uploads the image first, then sends the create/send request with its
 * URL), same ordering as the Advertisement banner upload above.
 */
export async function saveBroadcastMedia(file: File): Promise<string> {
  const ext = extensionFor(file.type, file.name);
  const hash = crypto.randomBytes(6).toString("hex");
  const pathname = `broadcasts/${hash}${ext}`;

  const blob = await put(pathname, file, {
    access: "public",
    addRandomSuffix: false,
  });

  return blob.url;
}

/**
 * Persists a background image for the one On Ground Activities registration
 * form under activity-form/<kind>-<hash>.<ext>. Not tied to a campaignId —
 * that form is platform-wide, not scoped to any event.
 */
export async function saveActivityFormMedia(
  kind: "activityBgWeb" | "activityBgMobile" | "activityLogo",
  file: File
): Promise<string> {
  const ext = extensionFor(file.type, file.name);
  const hash = crypto.randomBytes(6).toString("hex");
  const pathname = `activity-form/${kind}-${hash}${ext}`;

  const blob = await put(pathname, file, {
    access: "public",
    addRandomSuffix: false,
  });

  return blob.url;
}

// R2-05: the stored extension must come from the validated MIME type, never
// from the client-supplied filename — a caller can name a file whatever it
// wants while sending a MIME type that happens to pass the allow-list, and
// path.extname(name) would then dictate what the object was served as.
function extensionFor(mime: string, name: string): string {
  switch (mime) {
    case "image/jpeg":
    case "image/jpg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "video/mp4":
      return ".mp4";
    case "audio/mpeg":
    case "audio/mp3":
      return ".mp3";
    default: {
      // Only reached for a MIME type this app doesn't otherwise recognise —
      // every real call site validates file.type against a fixed allow-list
      // before calling here, so this is a defensive fallback, not the
      // primary path. Falls back to the filename's own extension so a
      // legitimate-but-unlisted type still gets a stored name, but strips
      // a leading dot mismatch and refuses to invent a name-derived
      // extension for the recognised types above.
      const fromName = path.extname(name || "").toLowerCase();
      return /^\.[a-z0-9]{1,5}$/.test(fromName) ? fromName : "";
    }
  }
}
