import { NextRequest, NextResponse } from "next/server";
import { verifyFirebasePhoneToken } from "@/lib/firebase-admin";
import { staffLoginSchema } from "@/lib/validators";
import { establishStaffSession, STAFF_COOKIE_NAME, STAFF_SESSION_MAX_AGE } from "@/lib/staff-auth";

/** Staff sign in — same Firebase phone-OTP flow as the storefront Customer
 *  login, but instead of find-or-creating an account this only signs in a
 *  number an admin has already added to the Staff directory. Unrecognized
 *  numbers are rejected; there's no self-service staff signup.
 *
 *  This is now one of two ways to reach a Staff session — see
 *  app/api/staff/whatsapp-otp/verify/route.ts for the WhatsApp OTP
 *  alternative app/staff/login/page.tsx actually uses today. Both share
 *  establishStaffSession() below this route's own phone verification. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = staffLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const verifiedPhone = await verifyFirebasePhoneToken(parsed.data.idToken);
  if (!verifiedPhone) {
    return NextResponse.json(
      { error: "Verification expired or invalid — please request a new code." },
      { status: 400 }
    );
  }

  const result = await establishStaffSession(verifiedPhone);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const res = NextResponse.json(result.body);
  res.cookies.set(STAFF_COOKIE_NAME, result.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STAFF_SESSION_MAX_AGE,
    path: "/",
  });
  return res;
}
