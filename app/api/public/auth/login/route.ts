import { NextRequest, NextResponse } from "next/server";
import { verifyFirebasePhoneToken } from "@/lib/firebase-admin";
import { establishCustomerSession, CUSTOMER_COOKIE_NAME, CUSTOMER_SESSION_MAX_AGE } from "@/lib/customer-auth";
import { customerLoginSchema } from "@/lib/validators";

/** Storefront login/signup — same Firebase phone-OTP flow as event
 *  registration, but instead of creating an EventRegistration this
 *  find-or-creates a Customer and signs them into a long-lived session
 *  cookie. No separate "signup" step: a first-time number is just created
 *  on the spot.
 *
 *  This is now one of two ways to reach a Customer session — see
 *  app/api/public/auth/whatsapp-otp/verify/route.ts for the WhatsApp OTP
 *  alternative the storefront's Login modal actually uses today. Both
 *  share establishCustomerSession() below this route's own phone
 *  verification, so the resulting session/response is identical either
 *  way. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = customerLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const verifiedPhone = await verifyFirebasePhoneToken(parsed.data.idToken);
  if (!verifiedPhone) {
    return NextResponse.json({ error: "Verification expired or invalid — please request a new code." }, { status: 400 });
  }

  const { token, body: loginBody } = await establishCustomerSession(verifiedPhone);
  const res = NextResponse.json(loginBody);
  res.cookies.set(CUSTOMER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CUSTOMER_SESSION_MAX_AGE,
  });
  return res;
}
