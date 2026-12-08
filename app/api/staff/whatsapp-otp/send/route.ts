import { NextRequest, NextResponse } from "next/server";
import { sendWhatsAppOtp } from "@/lib/whatsapp-otp";
import { whatsappOtpSendSchema } from "@/lib/validators";

/** Staff login page's "Send OTP" step (app/staff/login/page.tsx) — same
 *  direct-to-Meta WhatsApp send as the storefront version
 *  (app/api/public/auth/whatsapp-otp/send), just mounted under /api/staff
 *  for consistency with the rest of the staff API surface. Deliberately
 *  does NOT check whether the number is a registered StaffUser before
 *  sending — that check happens at verify time (same as the Firebase path
 *  always has), so this response can never be used to probe which numbers
 *  are staff accounts. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = whatsappOtpSendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const result = await sendWhatsAppOtp(parsed.data.mobile, "staff_login");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}
