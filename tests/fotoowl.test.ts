import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { store, prisma } from "./support/fake-prisma";
import { createCustomerSessionToken, CUSTOMER_COOKIE_NAME } from "../lib/customer-auth";
import { GET, POST, DELETE } from "../app/api/public/campaigns/[code]/face-search/route";
import { photoAccessWindow, eventPhotoAccessWindow, FACE_CONSENT_VERSION, FACE_CONSENT_TEXT } from "../lib/fotoowl-shared";
import { listMatchedPhotos, createFaceSearch } from "../lib/fotoowl";
import { probe } from "./support/probe";
import { IDS } from "./support/seed";
import { checkRateLimit } from "../lib/rate-limit";
import { loadProfilePhoto } from "../lib/fotoowl-profile-photo";

process.env.FOTOOWL_API_KEY = "test-only-provider-key";
const realFetch = globalThis.fetch;
const originalCreate = prisma.faceMatch.create;
const calls: { path: string; init?: RequestInit }[] = [];
const params = { params: { code: "DEMO" } };
const customer = { id: "customer1", mobile: "+919876543210", sessionVersion: 0, photoUrl: "https://test.public.blob.vercel-storage.com/customers/customer1/photo.jpg" };
let providerMode = "success";

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  store.customer = [{ ...customer }, { id: "other", mobile: "+919876543211", sessionVersion: 0 }];
  store.campaign = [{ id: "event1", code: "DEMO", name: "Event", goLiveAt: new Date(), deletedAt: null, cancelledAt: null, standaloneActivity: false, endDate: new Date(Date.now() - 86_400_000), fotoowlEventId: 123 }];
  store.order = [{ id: "order1", campaignId: "event1", customerId: customer.id, buyerMobile: "9876543210", status: "PAID" }];
  store.ticket = [{ id: "ticket1", campaignId: "event1", orderId: "order1", uniqueCode: "TICKET1", status: "ISSUED" }];
  store.faceMatch = []; store.faceConsent = []; calls.length = 0; providerMode = "success";
  prisma.faceMatch.create = async (args: any) => {
    if (store.faceMatch.some(r => r.ticketId === args.data.ticketId)) throw Object.assign(new Error("unique ticket"), { code: "P2002" });
    return originalCreate(args);
  };
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const path = String(url); calls.push({ path, init });
    if (path === customer.photoUrl) return new Response(new Uint8Array([255,216,255,224,0,0,0,0]), { headers: { "content-type": "image/jpeg" } });
    assert.equal((init?.headers as Record<string, string>)["x-api-key"], "test-only-provider-key");
    assert.equal(init?.cache, "no-store"); assert.equal(init?.redirect, "error");
    if (providerMode === "reject") return Response.json({ ok: false, message: "private-provider-details" });
    if (providerMode === "throttle") return Response.json({ ok: false }, { status: 429 });
    if (path.includes("/admin/api/gallery")) return Response.json({ ok: true, data: { id: 123, name: "Event", share_key: "private-gallery-key" } });
    if (path.endsWith("/admin/api/request-list")) return Response.json({ ok: true, data: { request_list: [{ request_id: 456, event_id: 123, image_count: 0, approval_status: providerMode === "pending" ? 0 : 1 }] } });
    if (path.endsWith("/open/api/request")) return Response.json({ ok: true, data: { request_id: 456, request_key: "private-request-key", ...(providerMode === "live-shape" ? {} : { event_id: providerMode === "wrong-event" ? 999 : 123 }) } });
    if (path.includes("/open/api/event/image-list")) {
      const query = new URL(path).searchParams;
      assert.equal(query.get("key"), "private-gallery-key");
      assert.equal(query.get("photos_with_request_id"), query.get("request_id"));
      assert.equal(query.get("request_id"), "456");
      if (providerMode === "zero-matches") return Response.json({ ok: true, data: { image_list: [] } });
      if (providerMode === "paginated" && query.get("page") === "0") return Response.json({ ok: true, data: { image_list: Array.from({ length: 24 }, (_, id) => ({ id, event_id: 123, original_url: `https://cdn.example.com/${id}.jpg` })) } });
      return Response.json({ ok: true, data: { image_list: [{ id: 1, event_id: providerMode === "wrong-event" ? 999 : 123, name: "photo.jpg", mime_type: "image/jpeg", original_url: "https://cdn.example.com/photo.jpg", download_img_url: "https://cdn.example.com/download.jpg" }] } });
    }
    throw new Error("Unexpected network call");
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; prisma.faceMatch.create = originalCreate; });

function req(method = "GET", options: { signedIn?: boolean; customerId?: string; ticketId?: string; consent?: boolean; mime?: string; origin?: string; page?: number } = {}) {
  const headers = new Headers();
  if (options.signedIn !== false) headers.set("cookie", `${CUSTOMER_COOKIE_NAME}=${createCustomerSessionToken(options.customerId || customer.id, 0)}`);
  if (options.origin) headers.set("origin", options.origin);
  let body: FormData | undefined;
  if (method === "POST") {
    body = new FormData(); body.append("ticketId", options.ticketId || "ticket1");
    body.append("consent", options.consent === false ? "false" : "true"); body.append("consentVersion", FACE_CONSENT_VERSION);
    body.append("selfie", new Blob([new Uint8Array([255,216,255,224,0,0,0,0])], { type: options.mime || "image/jpeg" }), "selfie.jpg");
  }
  return new NextRequest(`http://localhost:3000/api/public/campaigns/DEMO/face-search?ticketId=${options.ticketId || ""}&page=${options.page || 0}`, { method, headers, body });
}

test("15-day window closes exactly at expiry and never opens with a missing end date", () => {
  const end = new Date("2026-09-01T12:00:00Z");
  assert.equal(photoAccessWindow(end, end.getTime() - 1).open, false);
  assert.equal(photoAccessWindow(end, end.getTime()).open, true);
  assert.equal(photoAccessWindow(end, end.getTime() + 15 * 86_400_000 - 1).open, true);
  assert.equal(photoAccessWindow(end, end.getTime() + 15 * 86_400_000).open, false);
  assert.equal(photoAccessWindow(null).open, false);
});

test("metered operations can refuse requests when the shared limiter is unavailable", async () => {
  assert.equal((await checkRateLimit("fotoowl-create", "test-customer", 5, 3600, { failClosed: true })).ok, false);
});

test("Sports Fest pilot expires automatically and cannot enable other events or galleries", () => {
  const campaign = { code: "A9VAZB", fotoowlEventId: 357865, endDate: "2026-08-22T11:30:00Z" };
  const during = Date.parse("2026-09-10T12:00:00+05:30");
  assert.equal(eventPhotoAccessWindow(campaign, during).open, true);
  assert.equal(eventPhotoAccessWindow({ ...campaign, code: "OTHER" }, during).open, false);
  assert.equal(eventPhotoAccessWindow({ ...campaign, fotoowlEventId: 123 }, during).open, false);
  assert.equal(eventPhotoAccessWindow(campaign, Date.parse("2026-09-12T00:00:00+05:30")).open, false);
});

test("signed-out, other-customer, unpaid and void tickets cannot reach FotoOwl", async () => {
  assert.equal((await GET(req("GET", { signedIn: false }), params)).status, 401);
  assert.equal((await POST(req("POST", { customerId: "other" }), params)).status, 403);
  store.order[0].status = "CANCELLED";
  assert.equal((await GET(req(), params)).status, 403);
  store.order[0].status = "PAID"; store.ticket[0].status = "VOID";
  assert.equal((await GET(req(), params)).status, 403);
  assert.equal(calls.length, 0);
});

test("expired, future, unlinked, deleted and cancelled events cannot be searched", async () => {
  for (const values of [{ endDate: new Date(Date.now() - 16 * 86_400_000) }, { endDate: new Date(Date.now() + 86_400_000) }, { fotoowlEventId: null }, { deletedAt: new Date() }, { cancelledAt: new Date() }]) {
    const original = { ...store.campaign[0] }; Object.assign(store.campaign[0], values);
    assert.notEqual((await POST(req("POST"), params)).status, 200);
    store.campaign[0] = original;
  }
  assert.equal(calls.length, 0);
});

test("consent, real image bytes, ticket ownership and origin are checked before transmission", async () => {
  assert.equal((await POST(req("POST", { consent: false }), params)).status, 400);
  assert.equal((await POST(req("POST", { ticketId: "someone-elses-ticket" }), params)).status, 403);
  assert.equal((await POST(req("POST", { origin: "https://evil.example" }), params)).status, 403);
  assert.equal(calls.length, 0);
});

test("uses the saved profile photo and ignores a client-supplied face", async () => {
  const state = await (await GET(req(), params)).json();
  assert.equal(state.profilePhotoUrl, customer.photoUrl);
  assert.equal((await POST(req("POST", { mime: "image/png" }), params)).status, 200);
  const body = calls.find(c => c.path.endsWith("/open/api/request"))!.init!.body as FormData;
  assert.equal((body.get("file") as Blob).type, "image/jpeg");
  assert.ok(calls.some(c => c.path === customer.photoUrl));
});

test("missing and unsafe profile photos cannot cause network requests", async () => {
  for (const photoUrl of [null, "http://127.0.0.1/private", "https://example.com/face.jpg", "https://test.public.blob.vercel-storage.com/customers/other/photo.jpg"]) {
    store.customer[0].photoUrl = photoUrl;
    assert.equal((await POST(req("POST"), params)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("a non-buyer receives the ticket popup code even for an unlinked or expired event", async () => {
  store.campaign[0].fotoowlEventId = null;
  store.campaign[0].endDate = new Date(Date.now() - 20 * 86_400_000);
  const response = await GET(req("GET", { customerId: "other" }), params);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "TICKET_REQUIRED");
  assert.equal(calls.length, 0);
});

test("profile downloads reject corrupt and oversized images and never follow redirects", async () => {
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.redirect, "error");
    return new Response("not an image", { headers: { "content-type": "image/jpeg" } });
  }) as typeof fetch;
  await assert.rejects(() => loadProfilePhoto(customer.photoUrl, customer.id), /not a valid/);
  globalThis.fetch = (async () => new Response(new Uint8Array(4 * 1024 * 1024), { headers: { "content-type": "image/png" } })) as typeof fetch;
  await assert.rejects(() => loadProfilePhoto(customer.photoUrl, customer.id), /too large/);
});

test("creates one search, persists consent, restricts reads and caches photo pages without returning keys", async () => {
  assert.equal((await POST(req("POST"), params)).status, 200);
  const body = calls.find(c => c.path.endsWith("/open/api/request"))!.init!.body as FormData;
  assert.equal(body.get("event_id"), "123"); assert.equal(body.get("mobile_number"), null); assert.equal(body.get("requester_email_id"), null);
  assert.equal(store.faceConsent[0].consentText, `${FACE_CONSENT_VERSION}: ${FACE_CONSENT_TEXT}`);
  assert.equal((await POST(req("POST"), params)).status, 200);
  assert.equal(calls.filter(c => c.path.endsWith("/open/api/request")).length, 1);
  const response = await GET(req(), params); assert.equal(response.status, 200);
  const text = await response.text(); assert.ok(!text.includes("private-request-key") && !text.includes("test-only-provider-key"));
  assert.equal(JSON.parse(text).photos.length, 1);
  const url = new URL(calls.find(c => c.path.includes("image-list"))!.path);
  assert.equal(url.searchParams.get("request_id"), "456"); assert.equal(url.searchParams.get("request_key"), "private-request-key");
  assert.equal(url.searchParams.get("photos_with_request_id"), "456");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  await GET(req(), params); assert.equal(calls.filter(c => c.path.includes("image-list")).length, 1);
});

test("concurrent submissions create only one provider search", async () => {
  const result = await Promise.all([POST(req("POST"), params), POST(req("POST"), params)]);
  assert.ok(result.some(r => r.status === 200));
  assert.equal(calls.filter(c => c.path.endsWith("/open/api/request")).length, 1);
  assert.equal(store.faceMatch.length, 1);
});

test("accepts the live FotoOwl id/key response without event_id and keeps photo reads event-scoped", async () => {
  providerMode = "live-shape";
  assert.equal((await POST(req("POST"), params)).status, 200);
  const response = await GET(req(), params);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).photos.length, 1);
  const url = new URL(calls.find(c => c.path.includes("image-list"))!.path);
  assert.equal(url.searchParams.get("event_id"), "123");
  assert.equal(url.searchParams.get("request_id"), "456");
});

test("an empty filtered photo response returns no matches", async () => {
  providerMode = "zero-matches";
  assert.deepEqual(await listMatchedPhotos(123, 456, "key", 0), { photos: [], hasMore: false });
  assert.equal(calls.filter(c => c.path.includes("image-list")).length, 1);
});

test("stale zero admin counts do not suppress valid filtered matches", async () => {
  const result = await listMatchedPhotos(123, 456, "key", 0);
  assert.equal(result.photos.length, 1);
  assert.equal(result.hasMore, false);
  assert.equal(calls.filter(c => c.path.includes("image-list")).length, 1);
});

test("pagination follows filtered pages even when the admin count is zero", async () => {
  providerMode = "paginated";
  const first = await listMatchedPhotos(123, 456, "key", 0);
  assert.equal(first.photos.length, 24); assert.equal(first.hasMore, true);
  const second = await listMatchedPhotos(123, 456, "key", 1);
  assert.equal(second.photos.length, 1); assert.equal(second.hasMore, false);
});

test("pending provider requests cannot read photos", async () => {
  providerMode = "pending";
  await assert.rejects(() => listMatchedPhotos(123, 456, "key", 0), (e: any) => e.status === 409);
  assert.equal(calls.filter(c => c.path.includes("image-list")).length, 0);
});

test("provider rejection and throttling become safe errors, never empty success", async () => {
  providerMode = "reject";
  const response = await POST(req("POST"), params); assert.equal(response.status, 502);
  assert.ok(!(await response.text()).includes("private-provider-details"));
  providerMode = "throttle";
  await assert.rejects(() => listMatchedPhotos(123, 456, "key", 0), (e: any) => e.status === 429);
});

test("provider event mismatches are rejected and unscoped reads are impossible", async () => {
  providerMode = "wrong-event";
  await assert.rejects(() => createFaceSearch(123, new Blob()), /valid photo search/);
  await assert.rejects(() => listMatchedPhotos(123, 456, "key", 0), /different event/);
  const count = calls.length;
  await assert.rejects(() => listMatchedPhotos(123, 0, "", 0)); assert.equal(calls.length, count);
});

test("withdrawal works after expiry and removes only the customer's searches", async () => {
  await POST(req("POST"), params);
  store.faceMatch.push({ id: "other-match", ticketId: "other-ticket", cachedImages: { version: 1, customerId: "other" } });
  store.campaign[0].endDate = new Date(Date.now() - 20 * 86_400_000);
  assert.equal((await DELETE(req("DELETE"), params)).status, 200);
  assert.ok(store.faceConsent[0].revokedAt);
  assert.deepEqual(store.faceMatch.map(r => r.id), ["other-match"]);
});

test("gallery linking is restricted to platform admins, including same-organisation partners", async () => {
  const route = "app/api/campaigns/[id]/fotoowl/route.ts";
  assert.equal((await probe({ route, method: "GET", actor: "anonymous", params: { id: IDS.campA } })).status, 401);
  assert.equal((await probe({ route, method: "GET", actor: "partnerA", params: { id: IDS.campB } })).status, 403);
  const own = await probe({ route, method: "GET", actor: "partnerA", params: { id: IDS.campA } });
  assert.equal(own.status, 200); assert.equal(own.body.canLink, false); assert.deepEqual(own.body.galleries, []);
  assert.equal((await probe({ route, method: "PATCH", actor: "partnerA", params: { id: IDS.campA }, body: { eventId: 123 } })).status, 403);
  assert.equal((await probe({ route, method: "PATCH", actor: "platformAdmin", params: { id: IDS.campA }, body: { eventId: 123 } })).status, 400, "missing event end time");
  assert.equal((await probe({ route, method: "PATCH", actor: "platformAdmin", params: { id: IDS.campA }, body: { eventId: null } })).status, 200);
  assert.equal(calls.length, 0);
});

test("gallery changes and revoked consent prevent an old cached search from being reused", async () => {
  await POST(req("POST"), params); await GET(req(), params);
  const count = calls.length;
  store.faceConsent[0].revokedAt = new Date();
  assert.equal((await (await GET(req(), params)).json()).hasSearch, false);
  store.faceConsent[0].revokedAt = null; store.campaign[0].fotoowlEventId = 999;
  assert.equal((await (await GET(req(), params)).json()).hasSearch, false);
  assert.equal(calls.length, count);
});
