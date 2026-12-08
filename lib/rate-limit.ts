import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { NextRequest, NextResponse } from "next/server";

/**
 * R2-06: shared abuse-resistance limiter for the anonymous public surface.
 * Backed by Upstash Redis (REST API, works from any serverless runtime
 * without a persistent connection) so the limit is enforced across every
 * warm instance, not just the one handling a given request.
 *
 * UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN come from an Upstash
 * Redis database (upstash.com — free tier is enough for this volume);
 * copy them from the database's "REST API" tab into .env / Vercel's
 * environment variables. When they're not set (e.g. a fresh local clone
 * before the store is provisioned) every check below fails OPEN — logged
 * once, requests pass through unlimited — so local dev never breaks
 * because of a missing store; production should always have these set.
 *
 * Vercel's own "Connect a Project" flow for the Upstash marketplace
 * integration doesn't actually name the vars UPSTASH_REDIS_REST_URL/TOKEN —
 * it prepends whatever Custom Prefix you set to ITS OWN legacy Vercel KV
 * naming (…_KV_REST_API_URL / …_KV_REST_API_TOKEN), so both names are
 * checked here, preferring the plain Upstash names when both are present.
 */

const REST_URL =
  process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
const REST_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;

const redis = REST_URL && REST_TOKEN ? new Redis({ url: REST_URL, token: REST_TOKEN }) : null;

let warnedMissingConfig = false;
function warnOnceIfUnconfigured() {
  if (redis || warnedMissingConfig) return;
  warnedMissingConfig = true;
  console.warn(
    "[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN are not set — rate limiting is disabled. Set them in production."
  );
}

const limiters = new Map<string, Ratelimit>();

/** One limiter instance per (name, limit, windowSeconds) triple, cached for
 *  the life of the process — Ratelimit instances are cheap to reuse and
 *  the @upstash/ratelimit docs recommend not constructing a fresh one per
 *  request. */
function limiterFor(name: string, limit: number, windowSeconds: number): Ratelimit | null {
  if (!redis) return null;
  const key = `${name}:${limit}:${windowSeconds}`;
  let inst = limiters.get(key);
  if (!inst) {
    inst = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
      prefix: `ratelimit:${name}`,
      analytics: false,
    });
    limiters.set(key, inst);
  }
  return inst;
}

/** Best-effort caller IP from the headers Vercel/most proxies set. Never
 *  trust this for identity — it's only a bucketing key for abuse
 *  resistance, and a determined attacker can rotate it. */
export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

/** Checks and consumes one unit of `name`'s quota for `key`. Returns
 *  { ok: true } to proceed, or { ok: false, retryAfterSeconds } when the
 *  caller should be refused. Fails open (ok: true) if Redis isn't
 *  configured, so a missing store degrades to "no rate limiting" rather
 *  than "every request 500s". */
export async function checkRateLimit(
  name: string,
  key: string,
  limit: number,
  windowSeconds: number,
  options: { failClosed?: boolean } = {}
): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  warnOnceIfUnconfigured();
  const limiter = limiterFor(name, limit, windowSeconds);
  if (!limiter) return options.failClosed ? { ok: false, retryAfterSeconds: 60 } : { ok: true };

  try {
    const result = await limiter.limit(key);
    if (result.success) return { ok: true };
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)) };
  } catch (err) {
    // Metered operations must not silently become unlimited during a Redis outage.
    if (options.failClosed) return { ok: false, retryAfterSeconds: 60 };
    // A Redis outage shouldn't take the checkout/registration path down
    // with it — log and let the request through.
    console.error(`[rate-limit] ${name} check failed, allowing request`, err);
    return { ok: true };
  }
}

/** Convenience wrapper for route handlers: rate-limits by caller IP under
 *  `name`, and returns a ready-to-return 429 NextResponse when exceeded —
 *  otherwise returns null and the route continues normally.
 *
 *  const limited = await rateLimitByIp(req, "reservations", 20, 60);
 *  if (limited) return limited;
 */
export async function rateLimitByIp(
  req: NextRequest,
  name: string,
  limit: number,
  windowSeconds: number
): Promise<NextResponse | null> {
  const result = await checkRateLimit(name, clientIp(req), limit, windowSeconds);
  if (result.ok) return null;
  return NextResponse.json(
    { error: "Too many requests — please slow down and try again shortly." },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } }
  );
}
