import crypto from "crypto";

/**
 * Signed, stateless access token for the public (no-login) Live Dashboard
 * link — mirrors lib/customer-auth.ts's HMAC-cookie pattern (Node crypto,
 * NEXTAUTH_SECRET, base64url, constant-time compare) rather than inventing
 * a fourth auth scheme, but is deliberately NOT a cookie: the viewer may be
 * on a device with no admin/customer session at all, and the token is sent
 * back on every poll via a request header instead.
 *
 * The access code itself (Campaign.liveDashboardAccessCode) is folded into
 * the signing key. That means:
 *  - A token is only ever valid for the exact code it was issued for.
 *  - Regenerating the code (PATCH .../live-dashboard { regenerateCode }) or
 *    disabling the dashboard (which clears the code — see the admin route)
 *    silently invalidates every previously issued token, with no separate
 *    "token version" column to keep in sync.
 * This is why /verify (which checks the submitted code against the DB and
 * is rate-limited) is a separate, deliberately rarer call than the GET
 * polling endpoint (which only checks a token's signature — no DB write,
 * no rate-limit budget spent per poll).
 */

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12h — long enough to cover a full event day without re-entry

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is not set — refusing to sign tokens with an insecure fallback.");
    }
    return "dev-only-insecure-secret";
  }
  return s;
}

function hmac(payload: string, accessCode: string): string {
  return crypto.createHmac("sha256", `${secret()}:${accessCode}`).update(payload).digest("hex");
}

/** Issues a token for `campaignId`, signed against the access code that was
 *  correct at issue time. Called only from /verify, right after that route
 *  has already confirmed the submitted code matches. */
export function issueLiveDashboardToken(campaignId: string, accessCode: string): { token: string; expiresAt: number } {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = `${campaignId}.${exp}`;
  const sig = hmac(payload, accessCode);
  const token = Buffer.from(`${payload}.${sig}`).toString("base64url");
  return { token, expiresAt: exp };
}

/** Verifies a token against the campaign's CURRENT access code (fetched by
 *  the caller right before this runs). Returns true only if the token was
 *  issued for this exact campaign, hasn't expired, and was signed with the
 *  code that's still live — so a stale token from before a regenerate/
 *  disable fails exactly like a token that was never valid. */
export function verifyLiveDashboardToken(token: string, campaignId: string, currentAccessCode: string | null): boolean {
  if (!currentAccessCode) return false;
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 3) return false;
    const [tokenCampaignId, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!tokenCampaignId || !sig || !Number.isFinite(exp)) return false;
    if (tokenCampaignId !== campaignId) return false;
    if (Date.now() > exp) return false;

    const expected = hmac(`${tokenCampaignId}.${expStr}`, currentAccessCode);
    const sigBuf = Buffer.from(sig, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

    return true;
  } catch {
    return false;
  }
}

/** Constant-time comparison of the code a viewer submitted against the
 *  campaign's real access code. Case/whitespace-normalized the same way
 *  generateLiveDashboardAccessCode()'s output already is (see
 *  lib/event-code.ts's ALPHABET — uppercase, no ambiguous characters). */
export function accessCodeMatches(submitted: string, actual: string): boolean {
  const a = Buffer.from(submitted.trim().toUpperCase());
  const b = Buffer.from(actual.trim().toUpperCase());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
