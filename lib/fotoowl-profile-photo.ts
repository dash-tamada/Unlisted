import { FotoOwlError } from "./fotoowl";
import { MAX_SELFIE_BYTES } from "./fotoowl-shared";

// Profile URLs can be edited by the customer. Only fetch images uploaded to
// their own Blob folder; never fetch an arbitrary URL from a profile record.
export function profilePhotoUrl(value: string | null, customerId: string): string | null {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" && !url.username && !url.password && !url.port
      && /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname)
      && url.pathname.startsWith(`/customers/${customerId}/`) ? url.href : null;
  } catch { return null; }
}

export async function loadProfilePhoto(value: string | null, customerId: string): Promise<Blob> {
  const url = profilePhotoUrl(value, customerId);
  if (!url) throw new FotoOwlError(400, "Add a clear photo of yourself in My account before searching.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: controller.signal });
    const type = response.headers.get("content-type")?.split(";")[0].trim();
    if (!response.ok || !response.body || !type || !["image/jpeg", "image/png"].includes(type)) {
      throw new FotoOwlError(400, "Your profile photo could not be read. Upload a JPG or PNG in My account.");
    }
    if (Number(response.headers.get("content-length")) > MAX_SELFIE_BYTES) throw new FotoOwlError(400, "Your profile photo is too large. Upload a smaller photo in My account.");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.byteLength;
        if (size > MAX_SELFIE_BYTES) throw new FotoOwlError(400, "Your profile photo is too large. Upload a smaller photo in My account.");
        chunks.push(chunk);
      }
    } finally { await reader.cancel(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const valid = type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
    if (!valid) throw new FotoOwlError(400, "Your profile photo is not a valid JPG or PNG. Update it in My account.");
    return new Blob([bytes], { type });
  } catch (error) {
    if (error instanceof FotoOwlError) throw error;
    throw new FotoOwlError(503, "Could not load your profile photo. Please try again.");
  } finally { clearTimeout(timeout); }
}
