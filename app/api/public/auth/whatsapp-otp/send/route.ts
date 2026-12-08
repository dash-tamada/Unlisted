import { NextRequest, NextResponse } from "next/server";
import { sendWhatsAppOtp } from "@/lib/whatsapp-otp";
import { whatsappOtpSendSchema } from "@/lib/validators";

/** Storefront Login modal's "Send OTP" step (components/public/LoginModal.tsx)
 *  — generates a code, stores only its hash, and sends it over WhatsApp via
 *  Pinnacle (lib/pinnacle-whatsapp.ts). Never returns the code itself; a
 *  bare `{ success: true }` either way (rate-limited or not) is all the
 *  frontend needs to move to the "enter code" step. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = whatsappOtpSendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const result = await sendWhatsAppOtp(parsed.data.mobile, "customer_login");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}
