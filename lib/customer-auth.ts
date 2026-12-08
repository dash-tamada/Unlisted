import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";

/**
 * Session handling for storefront Customer accounts (the public homepage's
 * phone-OTP login) — a third, distinct auth track alongside NextAuth
 * (Admin) and lib/staff-auth.ts (StaffUser). Customers have no password;
 * their identity is just a verified mobile number (WhatsApp OTP sent
 * directly via the Meta Cloud API — see lib/whatsapp-otp.ts). Mirrors
 * staff-auth.ts exactly: a small HMAC token signed with Node's crypto,
 * stored in an httpOnly cookie, verified only in Node.js route
 * handlers/Server Components (not
 * Edge middleware — see middleware.ts, which was removed for this same
 * reason once /admin needed to accept this cookie too).
 */

export const CUSTOMER_COOKIE_NAME = "customer_session";
export const CUSTOMER_SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  // GO-23: never sign real sessions/OTPs with a hardcoded fallback. In
  // production a missing secret is a fatal misconfiguration — fail loudly at
  // first use rather than silently making every token forgeable. The dev
  // fallback is kept only for local development.
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is not set — refusing to sign tokens with an insecure fallback.");
    }
    return "dev-only-insecure-secret";
  }
  return s;
}

// R2-10: mirrors lib/staff-auth.ts's sessionVersion scheme — the token
// embeds the Customer.sessionVersion it was issued against, checked
// against the row's live value by every caller below. This is what lets a
// 30-day customer cookie be cut off on demand instead of only expiring.
function sign(customerId: string, exp: number, sessionVersion: number): string {
  const payload = `${customerId}.${exp}.${sessionVersion}`;
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("hex");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

function verify(token: string): { customerId: string; sessionVersion: number } | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 4) return null;
    const [customerId, expStr, versionStr, sig] = parts;
    const exp = Number(expStr);
    const sessionVersion = Number(versionStr);
    if (!customerId || !exp || Number.isNaN(exp) || Number.isNaN(sessionVersion) || !sig) return null;
    if (Date.now() > exp) return null;

    const expected = crypto.createHmac("sha256", secret()).update(`${customerId}.${expStr}.${versionStr}`).digest("hex");
    const sigBuf = Buffer.from(sig, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    return { customerId, sessionVersion };
  } catch {
    return null;
  }
}

/** Builds the signed cookie value a login route should set for a customer,
 *  pinned to whatever sessionVersion the row carries right now. */
export function createCustomerSessionToken(customerId: string, sessionVersion: number): string {
  const exp = Date.now() + CUSTOMER_SESSION_MAX_AGE * 1000;
  return sign(customerId, exp, sessionVersion);
}

/** The session token + response body for a signed-in Customer, however
 *  they authenticated — factored out so every login method (phone OTP and
 *  email+password) returns an identical shape and can never drift. Does no
 *  verification itself; the caller has already confirmed identity. `isStaff`
 *  only applies to phone accounts (staff are keyed by mobile), so an
 *  email-only account with no mobile is never staff. */
async function buildCustomerSession(customer: {
  id: string;
  mobile: string | null;
  name: string | null;
  isAdmin: boolean;
  sessionVersion: number;
}) {
  const staff = customer.mobile
    ? await prisma.staffUser.findUnique({ where: { mobile: customer.mobile } })
    : null;
  return {
    token: createCustomerSessionToken(customer.id, customer.sessionVersion),
    body: {
      success: true,
      signedIn: true,
      // Stripped of the +91 prefix to match what /api/public/auth/me
      // returns; null for an email-only account with no phone number.
      mobile: customer.mobile ? customer.mobile.replace(/^\+91/, "") : null,
      name: customer.name || null,
      isAdmin: customer.isAdmin,
      isStaff: !!staff,
    },
  };
}

/** Phone-OTP login (app/api/public/auth/whatsapp-otp/verify and the legacy
 *  Firebase app/api/public/auth/login): find-or-create the Customer for this
 *  verified E.164 mobile, then build their session. */
export async function establishCustomerSession(mobile: string) {
  const customer = await prisma.customer.upsert({ where: { mobile }, update: {}, create: { mobile } });
  return buildCustomerSession(customer);
}

/** Guards /api/public/* routes that need to know who's signed in. Returns
 *  the authenticated Customer, or null (not an error — most public routes
 *  work fine signed out; callers decide what that means). */
export async function getCustomerSession(req: NextRequest) {
  const token = req.cookies.get(CUSTOMER_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = verify(token);
  if (!decoded) return null;
  const customer = await prisma.customer.findUnique({ where: { id: decoded.customerId } });
  if (!customer || customer.sessionVersion !== decoded.sessionVersion) return null;
  return customer;
}

/** Guards Server Components using next/headers cookies(). */
export async function getCustomerSessionFromCookieStore(cookieStore: {
  get(name: string): { value: string } | undefined;
}) {
  const token = cookieStore.get(CUSTOMER_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = verify(token);
  if (!decoded) return null;
  const customer = await prisma.customer.findUnique({ where: { id: decoded.customerId } });
  if (!customer || customer.sessionVersion !== decoded.sessionVersion) return null;
  return customer;
}
