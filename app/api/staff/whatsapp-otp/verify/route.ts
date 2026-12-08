import { NextRequest, NextResponse } from "next/server";
import { verifyWhatsAppOtp } from "@/lib/whatsapp-otp";
import { establishStaffSession, STAFF_COOKIE_NAME, STAFF_SESSION_MAX_AGE } from "@/lib/staff-auth";
import { whatsappOtpVerifySchema } from "@/lib/validators";

/** Staff login page's "Verify & Sign In" step — checks the code the same
 *  way the storefront verify route does (lib/whatsapp-otp.ts), then hands
 *  off to establishStaffSession() exactly like the Firebase path in
 *  app/api/staff/login/route.ts, so a rejected/unrecognized/suspended
 *  number behaves identically either way. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = whatsappOtpVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const otpResult = await verifyWhatsAppOtp(parsed.data.mobile, parsed.data.code, "staff_login");
  if (!otpResult.ok) {
    return NextResponse.json({ error: otpResult.error }, { status: otpResult.status });
  }

  const sessionResult = await establishStaffSession(otpResult.phone);
  if (!sessionResult.ok) {
    return NextResponse.json({ error: sessionResult.error }, { status: sessionResult.status });
  }

  const res = NextResponse.json(sessionResult.body);
  res.cookies.set(STAFF_COOKIE_NAME, sessionResult.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STAFF_SESSION_MAX_AGE,
    path: "/",
  });
  return res;
}
