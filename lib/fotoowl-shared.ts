export const PHOTO_ACCESS_DAYS = 15;
export const PHOTO_PAGE_SIZE = 24;
export const MAX_SELFIE_BYTES = 3 * 1024 * 1024;
export const FACE_CONSENT_VERSION = "fotoowl-2026-09-10-v2";
export const FACE_CONSENT_TEXT = "I agree to use my profile photo with FotoOwl AI to find pictures of me at this event. I confirm the profile photo shows my own face. I can turn off photo search here; deletion of data held by FotoOwl can be requested through the organiser.";

export type MatchedPhoto = { id: number; name: string; url: string; downloadUrl: string | null };
export type PhotoPage = { photos: MatchedPhoto[]; hasMore: boolean };

// Temporary pilot requested by the organiser. It expires automatically and
// applies only to this website event paired with its verified FotoOwl gallery.
export function eventPhotoAccessWindow(campaign: { code: string; fotoowlEventId: number | null; endDate: Date | string | null }, now = Date.now()) {
  const pilotStarts = Date.parse("2026-09-10T00:00:00+05:30");
  const pilotEnds = Date.parse("2026-09-12T00:00:00+05:30");
  if (campaign.code === "A9VAZB" && campaign.fotoowlEventId === 357865 && now >= pilotStarts && now < pilotEnds) {
    return { open: true, expiresAt: new Date(pilotEnds).toISOString(), reason: null };
  }
  return photoAccessWindow(campaign.endDate, now);
}

export function photoAccessWindow(endDate: Date | string | null, now = Date.now()) {
  const end = endDate ? new Date(endDate).getTime() : NaN;
  const expires = end + PHOTO_ACCESS_DAYS * 86_400_000;
  return {
    open: Number.isFinite(end) && now >= end && now < expires,
    expiresAt: Number.isFinite(expires) ? new Date(expires).toISOString() : null,
    reason: !Number.isFinite(end) ? "The organiser needs to set the event end time." : now < end
      ? "Photo search opens after the event ends." : now >= expires
      ? "The 15-day photo access window has ended." : null,
  };
}

export function safePhotoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
