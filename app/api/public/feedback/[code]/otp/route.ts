import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppOtp } from "@/lib/whatsapp-otp";
import { normalizeImportedMobile } from "@/lib/validators";
import { rateLimitByIp } from "@/lib/rate-limit";

// Sends the verification code for a feedback form whose OTP toggle is on.
// Refuses for a closed form and for a form that doesn't ask for OTP at all,
// so this can't be used as a free OTP sender — same shape as
// app/api/public/forms/[code]/otp/route.ts.
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "feedback-otp", 10, 60);
  if (limited) return limited;

  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    select: { id: true },
  });
  if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const form = await prisma.eventFeedbackForm.findUnique({ where: { campaignId: campaign.id } });
  if (!form || !form.isOpen) return NextResponse.json({ error: "This feedback form isn't available." }, { status: 404 });
  if (!form.requireOtp) {
    return NextResponse.json({ error: "This form doesn't use mobile verification." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const check = normalizeImportedMobile(typeof body?.mobile === "string" ? body.mobile : "");
  if (!check.valid) {
    return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
  }

  const result = await sendWhatsAppOtp(check.value, "feedback_verify");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({ ok: true });
}
