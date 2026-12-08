import { NextRequest, NextResponse } from "next/server";
import { verifyWhatsAppOtp } from "@/lib/whatsapp-otp";
import { establishCustomerSession, CUSTOMER_COOKIE_NAME, CUSTOMER_SESSION_MAX_AGE } from "@/lib/customer-auth";
import { whatsappOtpVerifySchema } from "@/lib/validators";

/** Storefront Login modal's "Verify & Continue" step — checks the code
 *  against the most recently sent PhoneOtp row for this number (see
 *  lib/whatsapp-otp.ts), then find-or-creates the Customer and signs them
 *  in exactly the way app/api/public/auth/login/route.ts's Firebase path
 *  does (shared via establishCustomerSession — same response shape, same
 *  cookie), so the frontend's onSignedIn() handler doesn't need to know or
 *  care which OTP method was used. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = whatsappOtpVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const result = await verifyWhatsAppOtp(parsed.data.mobile, parsed.data.code, "customer_login");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const { token, body: loginBody } = await establishCustomerSession(result.phone);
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
