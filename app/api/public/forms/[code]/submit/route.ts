import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { normalizeActivityFormConfig, isRegistrationFormExpired } from "@/lib/activity-form";
import { verifyWhatsAppOtp } from "@/lib/whatsapp-otp";
import { LUCKY_DRAW_STATUSES, luckyDrawPublicUrl } from "@/lib/lucky-draw";
import { normalizeImportedMobile } from "@/lib/validators";
import { rateLimitByIp } from "@/lib/rate-limit";

const MAX_VALUE_LENGTH = 2000;

// Accepts one completed form. This is what writes to
// RegistrationFormSubmission — the table the admin Submissions view and CSV
// export read back.
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "form-submit", 20, 60);
  if (limited) return limited;

  const form = await prisma.registrationForm.findUnique({
    where: { code: params.code.toUpperCase() },
    include: { luckyDraw: { select: { code: true, status: true, drawAt: true, name: true } } },
  });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (isRegistrationFormExpired(form.expiresAt)) {
    return NextResponse.json({ error: "This form is closed and no longer accepting responses." }, { status: 410 });
  }

  const config = normalizeActivityFormConfig(form.config);
  const body = await req.json().catch(() => null);
  const rawValues = (body?.values ?? {}) as Record<string, unknown>;

  // The form sends 10 digits (the +91 is a fixed chip in the UI); this
  // stores it as +91XXXXXXXXXX, the same format every other mobile in this
  // codebase uses, and still accepts a full +91-prefixed value.
  const mobileCheck = normalizeImportedMobile(typeof body?.mobile === "string" ? body.mobile : "");
  if (!mobileCheck.valid) {
    return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
  }
  const mobile = mobileCheck.value;

  // Mandatory fields are enforced HERE, not only in the browser — the
  // asterisk in the UI is a courtesy, this is the actual rule.
  const values: Record<string, string> = {};
  for (const field of config.fields) {
    const raw = rawValues[field.id];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (field.required && !value) {
      return NextResponse.json({ error: `${field.label || "A required field"} is required.` }, { status: 400 });
    }
    if (value.length > MAX_VALUE_LENGTH) {
      return NextResponse.json({ error: `${field.label || "A field"} is too long.` }, { status: 400 });
    }
    if (field.type === "NUMBER" && value && !/^-?\d+(\.\d+)?$/.test(value)) {
      return NextResponse.json({ error: `${field.label || "A field"} must be a number.` }, { status: 400 });
    }
    if (field.type === "LINK" && value && !/^https?:\/\/.+/i.test(value)) {
      return NextResponse.json(
        { error: `${field.label || "A field"} must be a full URL starting with http:// or https://` },
        { status: 400 }
      );
    }
    values[field.id] = value;
  }

  let otpVerified = false;
  if (config.otpRequired) {
    const otp = typeof body?.otp === "string" ? body.otp : "";
    if (!otp) return NextResponse.json({ error: "Enter the verification code sent to your mobile." }, { status: 400 });
    const result = await verifyWhatsAppOtp(mobile, otp, "form_verify");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    otpVerified = true;
  }

  try {
    await prisma.registrationFormSubmission.create({
      data: { formId: form.id, mobile, otpVerified, values },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not record your response.", { exposeDetail: false });
  }

  // A form with a lucky draw hands the entrant the draw's landing page with
  // their confirmation — that link is the whole reason the draw has no
  // expiry, since they come back to it to watch the result.
  const draw = form.luckyDraw;
  const drawLive = !!draw && draw.status !== LUCKY_DRAW_STATUSES.STOPPED;

  return NextResponse.json({
    ok: true,
    message: config.confirmation.enabled ? config.confirmation.message : null,
    luckyDraw: drawLive && draw ? { name: draw.name, url: luckyDrawPublicUrl(draw.code), drawAt: draw.drawAt } : null,
  });
}
