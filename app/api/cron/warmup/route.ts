import { NextResponse } from "next/server";

// Keeps the hottest customer-facing serverless functions warm so real visitors
// don't eat a cold start. Vercel functions go cold after a few minutes of no
// traffic — during quiet hours the first visitor to the homepage / events feed
// / ad + social endpoints was paying a ~1–2s boot cost. Invoked by the Vercel
// Cron in vercel.json; it self-fetches a curated set of public, read-only paths
// (same deployment, via the request host) so each of their functions — and
// their Prisma DB connections — stays warm.

export const dynamic = "force-dynamic";
// The fan-out is parallel and quick, but give it headroom for a cold hop.
export const maxDuration = 30;

// Public, side-effect-free paths only. (No analytics/track — that's a POST that
// records events. Dynamic [code] pages are skipped: warming the shared page
// function via the homepage/events is enough, and a hardcoded code goes stale.)
const WARM_PATHS = [
  "/",
  "/events",
  "/api/public/campaigns",
  "/api/public/advertisements?placement=TOP",
  "/api/public/advertisements?placement=EVENT_DETAILS",
  "/api/public/settings/social",
  "/api/public/auth/me",
];

export async function GET(req: Request) {
  // Vercel Cron automatically sends `Authorization: Bearer <CRON_SECRET>` when
  // the CRON_SECRET env var is set. Require it when present so the endpoint
  // can't be hammered by a third party; when it's unset the route stays open
  // but only ever pings public, read-only endpoints.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const host = req.headers.get("host");
  if (!host) return NextResponse.json({ error: "No host header" }, { status: 400 });
  const base = `https://${host}`;

  const started = Date.now();
  const results = await Promise.allSettled(
    WARM_PATHS.map(async (path) => {
      const t = Date.now();
      const res = await fetch(base + path, { headers: { "x-warmup": "1" }, cache: "no-store" });
      // Drain the body so the function fully executes rather than being torn
      // down mid-response.
      await res.arrayBuffer().catch(() => {});
      return { path, status: res.status, ms: Date.now() - t };
    })
  );

  return NextResponse.json({
    ok: true,
    tookMs: Date.now() - started,
    warmed: results.map((r) => (r.status === "fulfilled" ? r.value : { error: String(r.reason) })),
  });
}
