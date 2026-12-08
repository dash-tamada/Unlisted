import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { verifyWhatsAppOtp } from "@/lib/whatsapp-otp";
import { normalizeImportedMobile } from "@/lib/validators";
import { rateLimitByIp } from "@/lib/rate-limit";
import { normalizeFeedbackFields, validateFeedbackAnswers } from "@/lib/event-feedback";

// Accepts one completed feedback form. This is what writes to
// EventFeedbackResponse — the table the admin "Feedback & Messages" tab's
// responses view and CSV export read back.
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "feedback-submit", 20, 60);
  if (limited) return limited;

  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    select: { id: true },
  });
  if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const form = await prisma.eventFeedbackForm.findUnique({ where: { campaignId: campaign.id } });
  if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!form.isOpen) {
    return NextResponse.json({ error: "This feedback form is no longer accepting responses." }, { status: 410 });
  }

  const fields = normalizeFeedbackFields(form.fields);
  const body = await req.json().catch(() => null);

  const mobileCheck = normalizeImportedMobile(typeof body?.mobile === "string" ? body.mobile : "");
  if (!mobileCheck.valid) {
    return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
  }
  const mobile = mobileCheck.value;

  const validated = validateFeedbackAnswers(fields, (body?.answers ?? {}) as Record<string, unknown>);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });

  let otpVerified = false;
  if (form.requireOtp) {
    const otp = typeof body?.otp === "string" ? body.otp : "";
    if (!otp) return NextResponse.json({ error: "Enter the verification code sent to your mobile." }, { status: 400 });
    const result = await verifyWhatsAppOtp(mobile, otp, "feedback_verify");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    otpVerified = true;
  }

  try {
    // One response per number per form (@@unique([formId, mobile])) — a
    // repeat visit updates the existing answers instead of creating a
    // duplicate row, so someone can come back and change their feedback.
    await prisma.eventFeedbackResponse.upsert({
      where: { formId_mobile: { formId: form.id, mobile } },
      create: { formId: form.id, mobile, otpVerified, answers: validated.answers },
      update: { otpVerified, answers: validated.answers },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not record your response.", { exposeDetail: false });
  }

  return NextResponse.json({ ok: true });
}
