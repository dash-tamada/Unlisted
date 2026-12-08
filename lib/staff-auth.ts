import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";

/**
 * Lightweight session handling for staff (Walk-in Desk / QR Scanner) logins
 * — deliberately separate from next-auth/Admin sessions since staff accounts
 * are a distinct, much more restricted role (no campaign settings access,
 * scoped only to campaigns they're assigned to). Rather than standing up a
 * second NextAuth provider, this signs a small HMAC token directly with
 * Node's crypto module and stores it in an httpOnly cookie.
 *
 * This intentionally runs only in Node.js route handlers / server
 * components (not Edge middleware) since `crypto.createHmac` isn't
 * available in the Edge runtime — page-level guards (see app/staff/layout.tsx)
 * call requireStaffSession() directly instead of relying on middleware.ts.
 */

export const STAFF_COOKIE_NAME = "staff_session";
export const STAFF_SESSION_MAX_AGE = 60 * 60 * 12; // 12 hours — a long shift, not a persistent login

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

// R2-10: the token embeds the StaffUser.sessionVersion it was issued
// against — requireStaffSession/getStaffSessionFromCookieStore compare
// this to the row's CURRENT value (which they fetch anyway) and reject a
// mismatch. This is what lets an admin invalidate a specific staff
// member's outstanding cookie on demand, not just by waiting out its 12h
// expiry or deleting the account outright.
function sign(staffId: string, exp: number, sessionVersion: number): string {
  const payload = `${staffId}.${exp}.${sessionVersion}`;
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("hex");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

function verify(token: string): { staffId: string; sessionVersion: number } | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 4) return null;
    const [staffId, expStr, versionStr, sig] = parts;
    const exp = Number(expStr);
    const sessionVersion = Number(versionStr);
    if (!staffId || !exp || Number.isNaN(exp) || Number.isNaN(sessionVersion) || !sig) return null;
    if (Date.now() > exp) return null;

    const expected = crypto.createHmac("sha256", secret()).update(`${staffId}.${expStr}.${versionStr}`).digest("hex");
    const sigBuf = Buffer.from(sig, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    return { staffId, sessionVersion };
  } catch {
    return null;
  }
}

/** Builds the signed cookie value a login route should set for a staff
 *  member — sessionVersion pinned to whatever the row carries right now. */
export function createStaffSessionToken(staffId: string, sessionVersion: number): string {
  const exp = Date.now() + STAFF_SESSION_MAX_AGE * 1000;
  return sign(staffId, exp, sessionVersion);
}

export type EstablishStaffSessionResult =
  | { ok: true; token: string; body: { staff: { id: string; name: string; mobile: string; role: string } } }
  | { ok: false; status: number; error: string };

/** What every successful staff login route needs to do once a mobile
 *  number has been independently verified (Firebase phone-OTP via
 *  app/api/staff/login, or WhatsApp OTP via
 *  app/api/staff/whatsapp-otp/verify) — factored out so both methods share
 *  one implementation of "does this number belong to a real, active staff
 *  account" rather than two copies that could drift. Unlike
 *  lib/customer-auth.ts#establishCustomerSession, this never creates a
 *  StaffUser — there's no self-service staff signup, a number must
 *  already be on file. */
export async function establishStaffSession(mobile: string): Promise<EstablishStaffSessionResult> {
  const staff = await prisma.staffUser.findUnique({ where: { mobile } });
  if (!staff) {
    return {
      ok: false,
      status: 401,
      error: "This mobile number isn't registered as a user. Ask your admin to add you first.",
    };
  }

  // An Event Partner/Partner Admin whose organization has been suspended or
  // disabled is blocked at sign-in with a clear message, rather than being
  // let in and immediately bounced by requireAdminSession()'s own org-status
  // check. Every other role is unaffected — only these two are ever
  // organization "owners"/admins whose access hinges on account status.
  if ((staff.role === "EVENT_PARTNER" || staff.role === "PARTNER_ADMIN") && staff.organizationId) {
    const org = await prisma.organization.findUnique({ where: { id: staff.organizationId }, select: { status: true } });
    if (!org || org.status !== "ACTIVE") {
      return {
        ok: false,
        status: 403,
        error: "Your organization's account has been suspended. Contact the platform administrator.",
      };
    }
  }

  return {
    ok: true,
    token: createStaffSessionToken(staff.id, staff.sessionVersion),
    body: { staff: { id: staff.id, name: staff.name, mobile: staff.mobile, role: staff.role } },
  };
}

/** Guards /api/staff/* routes. Returns the authenticated StaffUser, or null. */
export async function requireStaffSession(req: NextRequest) {
  const token = req.cookies.get(STAFF_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = verify(token);
  if (!decoded) return null;
  const staff = await prisma.staffUser.findUnique({ where: { id: decoded.staffId } });
  if (!staff || staff.sessionVersion !== decoded.sessionVersion) return null;
  return staff;
}

/** Guards /staff/* pages (Server Components) using next/headers cookies(). */
export async function getStaffSessionFromCookieStore(cookieStore: { get(name: string): { value: string } | undefined }) {
  const token = cookieStore.get(STAFF_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = verify(token);
  if (!decoded) return null;
  const staff = await prisma.staffUser.findUnique({ where: { id: decoded.staffId } });
  if (!staff || staff.sessionVersion !== decoded.sessionVersion) return null;
  return staff;
}

/** Confirms a staff member is assigned to a given campaign before letting them touch its data. */
export async function requireStaffAssignment(staffId: string, campaignId: string) {
  const assignment = await prisma.staffAssignment.findUnique({
    where: { staffId_campaignId: { staffId, campaignId } },
  });
  return !!assignment;
}
