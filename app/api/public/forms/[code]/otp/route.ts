import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeActivityFormConfig, isRegistrationFormExpired } from "@/lib/activity-form";
import { sendWhatsAppOtp } from "@/lib/whatsapp-otp";
import { normalizeImportedMobile } from "@/lib/validators";

// Sends the verification code for a form whose Mobile Verification is on.
// Refuses for an expired form and for a form that doesn't ask for OTP at
// all, so this can't be used as a free OTP sender.
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const form = await prisma.registrationForm.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (isRegistrationFormExpired(form.expiresAt)) {
    return NextResponse.json({ error: "This form is closed." }, { status: 410 });
  }

  const config = normalizeActivityFormConfig(form.config);
  if (!config.otpRequired) {
    return NextResponse.json({ error: "This form doesn't use mobile verification." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const check = normalizeImportedMobile(typeof body?.mobile === "string" ? body.mobile : "");
  if (!check.valid) {
    return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
  }

  const result = await sendWhatsAppOtp(check.value, "form_verify");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({ ok: true });
}
