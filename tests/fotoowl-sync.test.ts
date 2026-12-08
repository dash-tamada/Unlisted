import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { store } from "./support/fake-prisma";
import { ensureFotoowlGallery, syncFotoowlEvents, connectFotoowlGallery } from "../lib/fotoowl-sync";
import { createFotoowlGallery } from "../lib/fotoowl";
import { GET as cron } from "../app/api/cron/fotoowl-sync/route";
import { probe } from "./support/probe";
import { hasSameRequestOrigin } from "../lib/request-origin";

const realFetch = globalThis.fetch;
const apiKey = process.env.FOTOOWL_API_KEY;
const cronSecret = process.env.CRON_SECRET;
let galleries: { id: number; name: string; date?: string; share_key?: string; description?: string; location?: string; is_expired?: boolean }[];
let calls: { path: string; body: any }[];
let mode = "success";
function event(overrides = {}) {
  return { id: "local1", code: "ABC234", name: "Sports Fest", fotoowlEventId: null, fotoowlSyncStatus: "QUEUED", fotoowlSyncError: null,
    startDate: new Date("2026-10-01T19:00:00Z"), endDate: new Date("2026-10-02T19:00:00Z"),
    venue: "Arena", city: "Hyderabad", deletedAt: null, cancelledAt: null, standaloneActivity: false, createdAt: new Date(), ...overrides };
}
beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  process.env.FOTOOWL_API_KEY = "test-only-fotoowl";
  delete process.env.CRON_SECRET;
  galleries = []; calls = []; mode = "success";
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const parsed = new URL(url); const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ path: parsed.pathname, body });
    assert.equal((init?.headers as any)["x-api-key"], "test-only-fotoowl");
    if (parsed.pathname === "/admin/api/event") {
      if (mode === "lost-reply") { galleries.push({ id: 900, name: body.event_name, date: body.date, share_key: body.share_key }); throw new Error("secret-provider-url"); }
      return Response.json({ ok: true, data: mode === "bad-shape" ? {} : { event_id: 900, event_name: body.event_name } });
    }
    if (parsed.pathname === "/admin/api/event-list") {
      if (mode === "read-failure") return Response.json({ ok: false, message: "secret-provider-url" }, { status: 500 });
      const page = Number(parsed.searchParams.get("page"));
      return Response.json({ ok: true, data: galleries.slice(page * 20, (page + 1) * 20) });
    }
    if (parsed.pathname === "/admin/api/gallery") {
      const gallery = galleries.find(g => g.id === Number(parsed.searchParams.get("event_id")));
      return Response.json({ ok: true, data: gallery });
    }
    throw new Error(`Unexpected path ${parsed.pathname}`);
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
  if (apiKey === undefined) delete process.env.FOTOOWL_API_KEY; else process.env.FOTOOWL_API_KEY = apiKey;
  if (cronSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = cronSecret;
});

test("an admin-created event creates one gallery, maps its ID and sends IST dates", async () => {
  store.campaign = [event()];
  await ensureFotoowlGallery("local1");
  assert.equal(store.campaign[0].fotoowlEventId, 900);
  assert.equal(store.campaign[0].fotoowlSyncStatus, "LINKED");
  assert.equal(store.fotoowlSyncedGallery[0].campaignId, "local1");
  assert.equal(calls[0].body.date, "2026-10-02");
  assert.equal(calls[0].body.end_date, "2026-10-03");
  assert.equal(calls[0].body.location, "Arena, Hyderabad");
  assert.match(calls[0].body.share_key, /^\d{6}$/);
  assert.equal(calls[0].body.share_key, store.fotoowlCreationKey[0].shareKey);
  await ensureFotoowlGallery("local1");
  assert.equal(calls.length, 1);
});

test("concurrent saves claim a gallery creation only once", async () => {
  store.campaign = [event()];
  await Promise.all([ensureFotoowlGallery("local1"), ensureFotoowlGallery("local1")]);
  assert.equal(calls.filter(c => c.path === "/admin/api/event").length, 1);
});

test("incomplete drafts, activities, disconnected and deleted events do not create galleries", async () => {
  for (const override of [{ startDate: null }, { standaloneActivity: true }, { fotoowlSyncStatus: "NONE" }, { deletedAt: new Date() }, { cancelledAt: new Date() }]) {
    store.campaign = [event(override)]; await ensureFotoowlGallery("local1");
  }
  assert.equal(calls.length, 0);
});

test("a lost create reply is recovered by the exact stable key without another create", async () => {
  store.campaign = [event()]; mode = "lost-reply";
  await ensureFotoowlGallery("local1");
  assert.equal(store.campaign[0].fotoowlSyncStatus, "REVIEW");
  assert.ok(!store.campaign[0].fotoowlSyncError.includes("secret-provider-url"));
  await ensureFotoowlGallery("local1");
  const result = await syncFotoowlEvents();
  assert.equal(result.recovered, 1);
  assert.equal(store.campaign.length, 1);
  assert.equal(store.campaign[0].fotoowlEventId, 900);
  assert.equal(calls.filter(c => c.path === "/admin/api/event").length, 1);
});

test("an unrecognized create response never pretends the gallery is connected", async () => {
  mode = "bad-shape";
  await assert.rejects(() => createFotoowlGallery({ name: "Event", date: "2026-10-01", shareKey: "123456" }), /did not confirm/);
});

test("a matching numeric key without the original name/date cannot recover another gallery", async () => {
  store.campaign = [event({ fotoowlSyncStatus: "REVIEW" })];
  store.fotoowlCreationKey = [{ campaignId: "local1", shareKey: "123456", expectedName: "Sports Fest", expectedDate: "2026-10-02" }];
  galleries = [{ id: 101, name: "Another event", date: "2026-10-02", share_key: "123456" }];
  const result = await syncFotoowlEvents();
  assert.equal(result.recovered, 0); assert.equal(result.imported, 0);
  assert.equal(store.campaign[0].fotoowlEventId, null);
  galleries[0].name = "Sports Fest"; galleries[0].date = "2026-10-03";
  assert.equal((await syncFotoowlEvents()).recovered, 0);
});

test("FotoOwl-created galleries import once as linked, unpublished drafts without invented event times", async () => {
  galleries = [{ id: 101, name: "FotoOwl Event", date: "2026-10-01", location: "Venue" }];
  let result = await syncFotoowlEvents();
  assert.equal(result.imported, 1);
  assert.equal(store.campaign[0].fotoowlEventId, 101);
  assert.equal(store.campaign[0].status, "DRAFT");
  assert.equal(store.campaign[0].goLiveAt, null);
  assert.equal(store.campaign[0].organizationId, null);
  assert.ok(!store.campaign[0].startDate && !store.campaign[0].endDate);
  assert.equal(store.campaign[0].eventDescription, null);
  assert.equal(store.campaign[0].fotoowlSyncStatus, "LINKED");
  result = await syncFotoowlEvents();
  assert.equal(result.imported, 0); assert.equal(store.campaign.length, 1);
  assert.equal(calls.filter(c => c.path === "/admin/api/event").length, 0);
});

test("same-name events are not silently linked and existing linked IDs are skipped", async () => {
  store.campaign = [event({ fotoowlSyncStatus: "NONE" }), event({ id: "linked", code: "XYZ234", fotoowlEventId: 102, fotoowlSyncStatus: "LINKED" })];
  galleries = [{ id: 101, name: "Sports Fest" }, { id: 102, name: "Existing" }];
  const result = await syncFotoowlEvents();
  assert.equal(result.imported, 1); assert.equal(result.skipped, 1);
  assert.equal(store.campaign[0].fotoowlEventId, null);
});

test("disconnecting and deleting an imported event does not import it again", async () => {
  galleries = [{ id: 101, name: "Remote" }];
  await syncFotoowlEvents();
  await connectFotoowlGallery(store.campaign[0].id, null);
  assert.equal((await syncFotoowlEvents()).imported, 0);
  store.campaign = [];
  assert.equal((await syncFotoowlEvents()).imported, 0);
});

test("one gallery cannot be manually assigned to another event", async () => {
  store.campaign = [event({ fotoowlSyncStatus: "NONE" })];
  store.fotoowlSyncedGallery = [{ eventId: 101, campaignId: "another-event" }];
  await assert.rejects(() => connectFotoowlGallery("local1", 101), /already assigned/);
  assert.equal(store.campaign[0].fotoowlEventId, null);
});

test("pagination resumes across bounded runs and wraps after the last page", async () => {
  galleries = Array.from({ length: 22 }, (_, i) => ({ id: 100 + i, name: `Gallery ${i}` }));
  for (let run = 0; run < 4; run++) assert.equal((await syncFotoowlEvents()).hasMore, true);
  assert.equal(store.fotoowlSyncCursor[0].page, 1);
  assert.equal((await syncFotoowlEvents()).hasMore, false);
  assert.equal(store.campaign.length, 22);
  assert.equal(store.fotoowlSyncCursor[0].page, 0);
});

test("another sync lease is respected; read failures release the lease and keep the cursor", async () => {
  store.fotoowlSyncCursor = [{ id: "singleton", page: 2, offset: 1, leaseUntil: new Date(Date.now() + 60000), leaseToken: "other" }];
  await assert.rejects(() => syncFotoowlEvents(), /already running/);
  assert.equal(calls.length, 0);
  store.fotoowlSyncCursor[0].leaseUntil = new Date(0); mode = "read-failure";
  await assert.rejects(() => syncFotoowlEvents());
  assert.equal(store.fotoowlSyncCursor[0].page, 2);
  assert.equal(store.fotoowlSyncCursor[0].offset, 1);
  assert.equal(store.fotoowlSyncCursor[0].leaseToken, null);
});

test("sync routes refuse customers, partners and missing or incorrect cron secrets", async () => {
  for (const actor of ["anonymous", "customer", "partnerA", "partnerAdminA"]) {
    const result = await probe({ route: "app/api/admin/fotoowl/sync/route.ts", method: "POST", actor });
    assert.ok([401, 403].includes(result.status));
  }
  assert.equal((await cron(new NextRequest("http://localhost/api/cron/fotoowl-sync"))).status, 401);
  process.env.CRON_SECRET = "test-only-cron";
  assert.equal((await cron(new NextRequest("http://localhost/api/cron/fotoowl-sync", { headers: { authorization: "Bearer wrong" } }))).status, 401);
  assert.equal(calls.length, 0);
});

test("origin checks support the real localhost host and reject cross-site, null and forged forwarded origins", () => {
  const request = (origin: string) => new NextRequest("http://localhost:3000/api/test", { headers: { host: "127.0.0.1:3000", origin, "x-forwarded-host": "evil.example" } });
  assert.equal(hasSameRequestOrigin(request("http://127.0.0.1:3000")), true);
  for (const origin of ["https://evil.example", "http://evil.example", "null", "http://127.0.0.1:4000", "https://127.0.0.1:3000", "http://127.0.0.1:3000/path"]) {
    assert.equal(hasSameRequestOrigin(request(origin)), false);
  }
});

test("event creation queues name-only drafts and connects a complete event through the real route", async () => {
  const draft = await probe({ route: "app/api/campaigns/route.ts", method: "POST", actor: "platformAdmin", body: { name: "Name-only draft" } });
  assert.equal(draft.status, 201);
  assert.equal(draft.body.campaign.fotoowlSyncStatus, "QUEUED");
  assert.equal(calls.length, 0);
  const complete = await probe({ route: "app/api/campaigns/route.ts", method: "POST", actor: "platformAdmin", body: { name: "Complete event", startDate: "2026-10-01T18:00", endDate: "2026-10-01T22:00" } });
  assert.equal(complete.status, 201);
  assert.equal(complete.body.campaign.fotoowlEventId, 900);
});
