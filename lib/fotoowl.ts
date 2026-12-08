import { z } from "zod";
import { PHOTO_PAGE_SIZE, safePhotoUrl, type PhotoPage } from "./fotoowl-shared";

// Imported only by route handlers. Never return provider keys or raw errors to clients.
export class FotoOwlError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function fotoowlConfigured() { return !!process.env.FOTOOWL_API_KEY?.trim(); }

async function request(path: string, init: RequestInit = {}) {
  if (!fotoowlConfigured()) throw new FotoOwlError(503, "Photo search is not configured yet.");
  const base = new URL(process.env.FOTOOWL_API_BASE_URL || "https://api.fotoowl.ai");
  if (base.protocol !== "https:" || base.username || base.password) throw new FotoOwlError(503, "Photo search configuration needs attention.");
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const response = await fetch(new URL(path, base), {
      ...init, cache: "no-store", redirect: "error", signal: abort.signal,
      headers: { ...init.headers, "x-api-key": process.env.FOTOOWL_API_KEY!.trim() },
    });
    if (response.status === 429) throw new FotoOwlError(429, "Photo search is busy. Please try again in a minute.");
    const envelope = await response.json().catch(() => null);
    if (!response.ok || envelope?.ok !== true) {
      // Do not log provider bodies: they can contain private URLs, keys or guest data.
      throw new FotoOwlError(502, "FotoOwl could not complete this request. Please try again later or contact the organiser.");
    }
    return envelope.data as unknown;
  } catch (error) {
    if (error instanceof FotoOwlError) throw error;
    throw new FotoOwlError(502, "Photo search could not connect. Please try again shortly.");
  } finally { clearTimeout(timer); }
}

const gallerySchema = z.object({
  id: z.number().int().positive(), name: z.string(),
  pass_key: z.string().nullable().optional(), share_key: z.string().nullable().optional(),
  mark_delete: z.boolean().optional(), is_delete: z.boolean().optional(),
  date: z.string().nullable().optional(), description: z.string().nullable().optional(),
  location: z.string().nullable().optional(), is_expired: z.boolean().optional(),
});

export async function getFotoowlGallery(eventId: number) {
  const parsed = gallerySchema.safeParse(await request(`/admin/api/gallery?event_id=${eventId}`));
  if (!parsed.success || parsed.data.id !== eventId || parsed.data.mark_delete || parsed.data.is_delete) {
    throw new FotoOwlError(400, "This FotoOwl gallery is not available. Check the gallery ID.");
  }
  return parsed.data;
}

export async function listFotoowlGalleries(page: number, search: string, sortType = 3) {
  const query = new URLSearchParams({ page: String(page), page_size: "20", search_text: search, sort_type: String(sortType) });
  const data = await request(`/admin/api/event-list?${query}`);
  if (data == null) return [];
  const parsed = z.array(z.object({ id: z.number().int().positive(), name: z.string(), date: z.string().nullable().optional(), is_expired: z.boolean().optional() })).safeParse(data);
  if (!parsed.success) throw new FotoOwlError(502, "FotoOwl returned an unreadable gallery list.");
  return parsed.data.map(g => ({ id: g.id, name: g.name, date: g.date || undefined, expired: !!g.is_expired }));
}

export async function createFotoowlGallery(input: { name: string; date: string; endDate?: string; description?: string; location?: string; shareKey: string }) {
  const data = await request("/admin/api/event", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_name: input.name, event_type: 0, date: input.date, end_date: input.endDate,
      description: input.description, location: input.location, share_key: input.shareKey }) });
  const parsed = z.object({ event_id: z.number().int().positive().max(2147483647) }).safeParse(data);
  if (!parsed.success) throw new FotoOwlError(502, "FotoOwl did not confirm the new gallery. Check FotoOwl before trying again.");
  return parsed.data.event_id;
}

export async function createFaceSearch(eventId: number, selfie: Blob) {
  const gallery = await getFotoowlGallery(eventId);
  const body = new FormData();
  body.append("event_id", String(eventId));
  body.append("file", selfie, selfie.type === "image/png" ? "selfie.png" : "selfie.jpg");
  if (gallery.share_key) body.append("key", gallery.share_key);
  // Contact details are optional; only the selfie and event identifier are sent.
  // The live API omits event_id although the supplied OpenAPI example includes
  // it. We already verified the gallery and submitted this exact event_id.
  // Reject an explicit mismatch, but accept a response containing only id/key.
  const parsed = z.object({ request_id: z.number().int().positive(), event_id: z.number().int().positive().optional(), request_key: z.string().min(1) })
    .safeParse(await request("/open/api/request", { method: "POST", body }));
  if (!parsed.success || (parsed.data.event_id !== undefined && parsed.data.event_id !== eventId)) throw new FotoOwlError(502, "FotoOwl did not return a valid photo search.");
  return { ...parsed.data, event_id: eventId };
}

export async function listMatchedPhotos(eventId: number, requestId: number, requestKey: string, page: number): Promise<PhotoPage> {
  if (!Number.isSafeInteger(requestId) || requestId <= 0 || !requestKey) throw new FotoOwlError(400, "Create a photo search first.");
  const gallery = await getFotoowlGallery(eventId);
  await assertRequestApproved(eventId, requestId);
  // request_id authenticates the guest; photos_with_request_id filters photos.
  // The admin image_count can be zero while this filtered endpoint has matches.
  // Read and paginate the actual results instead of using that count as a gate.
  const query = new URLSearchParams({ event_id: String(eventId), request_id: String(requestId), request_key: requestKey,
    photos_with_request_id: String(requestId), page: String(page), page_size: String(PHOTO_PAGE_SIZE), order_by: "1", order_asc: "true" });
  if (gallery.share_key) query.set("key", gallery.share_key);
  const parsed = z.object({ image_list: z.array(z.object({
    id: z.number().int(), event_id: z.number().int(), name: z.string().optional(),
    original_url: z.string(), download_img_url: z.string().optional(), mime_type: z.string().optional(),
  })) }).safeParse(await request(`/open/api/event/image-list?${query}`));
  if (!parsed.success) throw new FotoOwlError(502, "FotoOwl returned an unreadable photo list.");
  if (parsed.data.image_list.some(p => p.event_id !== eventId)) throw new FotoOwlError(502, "FotoOwl returned photos for a different event.");
  return {
    photos: parsed.data.image_list.flatMap(p => {
      const url = safePhotoUrl(p.original_url);
      return url && (!p.mime_type || p.mime_type.startsWith("image/"))
        ? [{ id: p.id, name: p.name || "Event photo", url, downloadUrl: safePhotoUrl(p.download_img_url) }] : [];
    }),
    hasMore: parsed.data.image_list.length === PHOTO_PAGE_SIZE,
  };
}

async function assertRequestApproved(eventId: number, requestId: number): Promise<void> {
  const schema = z.object({ request_list: z.array(z.object({
    request_id: z.number().int().positive(), event_id: z.number().int().positive(),
    approval_status: z.number().int(),
  })) });
  const started = Date.now();
  // The supplied API offers event-scoped pagination but no exact request-id
  // lookup. Bound the fallback and fail closed if a request cannot be verified.
  for (let page = 0; page < 10 && Date.now() - started < 20_000; page++) {
    const parsed = schema.safeParse(await request("/admin/api/request-list", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_id_list: [eventId], page, page_size: 100, order_by: 0, desc: true, approval_status: "all" }) }));
    if (!parsed.success) break;
    const found = parsed.data.request_list.find(r => r.request_id === requestId && r.event_id === eventId);
    if (found) {
      if (found.approval_status !== 1) throw new FotoOwlError(409, "Your photo search is awaiting approval from the organiser.");
      return;
    }
    if (parsed.data.request_list.length < 100) break;
  }
  throw new FotoOwlError(502, "FotoOwl could not verify your photo matches. Please contact the organiser.");
}
