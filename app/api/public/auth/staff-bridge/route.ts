import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";
import { createStaffSessionToken, STAFF_COOKIE_NAME, STAFF_SESSION_MAX_AGE } from "@/lib/staff-auth";

/** Lets a signed-in storefront Customer whose mobile number is also
 *  registered as Staff jump straight into the Staff Portal, without
 *  going through /staff/login and a second OTP — their number was
 *  already Firebase-verified when they signed in as a customer, so
 *  re-verifying here adds no security, just friction. Issues a
 *  staff_session cookie alongside their existing customer_session. */
export async function POST(req: NextRequest) {
  const customer = await getCustomerSession(req);
  if (!customer) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }

  // Staff are keyed by mobile, so an email+password account (no phone) can
  // never be staff — skip the lookup and reject.
  const staff = customer.mobile
    ? await prisma.staffUser.findUnique({ where: { mobile: customer.mobile } })
    : null;
  if (!staff) {
    return NextResponse.json({ error: "This number isn't registered as staff." }, { status: 403 });
  }

  // The role goes back with the response so the caller can send the user to
  // the right place. Without it this route's only signal was ok/not-ok, and
  // the storefront header pushed everyone to /staff — which quietly demoted
  // a platform Admin to a staff-portal user every time they came in this way.
  const res = NextResponse.json({ success: true, role: staff.role });
  res.cookies.set(STAFF_COOKIE_NAME, createStaffSessionToken(staff.id, staff.sessionVersion), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: STAFF_SESSION_MAX_AGE,
  });
  return res;
}
