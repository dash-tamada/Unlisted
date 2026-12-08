import crypto from "crypto";
import { prisma } from "./prisma";
import { normalizeWhatsAppNumber } from "./twilio";
import { sendPinnacleOtp } from "./pinnacle-whatsapp";
import {
  OTP_LENGTH,
  OTP_TTL_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_MAX_SENDS_PER_WINDOW,
  OTP_SEND_WINDOW_SECONDS,
} from "./otp-constants";

/**
 * WhatsApp OTP send/verify, backed by the PhoneOtp table (see
 * prisma/schema.prisma) and the `login_otp` template, sent via Pinnacle
 * (see lib/pinnacle-whatsapp.ts#sendPinnacleOtp). Shared by four surfaces:
 *   - app/api/public/auth/whatsapp-otp/{send,verify} (storefront Customer)
 *   - app/api/staff/whatsapp-otp/{send,verify} (Staff)
 *   - app/api/public/forms/[code]/{otp,submit} (public form verification)
 *   - app/api/public/feedback/[code]/{otp,submit} (event feedback form's own
 *     OTP toggle — see lib/event-feedback.ts / EventFeedbackForm.requireOtp)
 * Verifying only proves the caller controls `phone` — it grants no access
 * by itself; each route decides separately what a verified number may do.
 *
 * Every function returns a discriminated result object rather than
 * throwing for "expected" failures (bad phone, wrong code, rate limited,
 * etc.) so callers can turn `error` straight into a user-facing message
 * without a try/catch for the normal-path cases.
 *
 * R2-10: `purpose` scopes a code to the surface that issued it — before
 * this, PhoneOtp had no such column, and verifyWhatsAppOtp matched purely
 * on phone + recency, so a code sent for (say) a public form's OTP gate
 * would also verify against the storefront or staff login for the same
 * number. Every send/verify call site must now agree on the same Purpose.
 */
export type OtpPurpose = "customer_login" | "staff_login" | "form_verify" | "feedback_verify";

function otpSecret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  // GO-23: never sign real sessions/OTPs with a hardcoded fallback. In
  // production a missing secret is a fatal misconfiguration — fail loudly at
  // first use rather than silently making every token forgeable. The dev
  // fallback is kept only for local development.
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is not set — refusing to sign tokens with an insecure fallback.");
    }
    return "dev-only-insecure-secret";
  }
  return s;
}

/** HMAC-SHA256 of the code, salted with the phone number so the same code
 *  hashes differently for two different numbers. The plaintext code is
 *  never written to the database — only this hash. */
function hashOtp(phone: string, code: string): string {
  return crypto.createHmac("sha256", otpSecret()).update(`${phone}.${code}`).digest("hex");
}

function generateCode(): string {
  // crypto.randomInt is a CSPRNG (unlike Math.random) — appropriate for a
  // value that gates account access.
  const max = 10 ** OTP_LENGTH;
  return crypto.randomInt(0, max).toString().padStart(OTP_LENGTH, "0");
}

export type SendOtpResult = { ok: true } | { ok: false; status: number; error: string };

/** Generates a code, stores its hash, sends it over WhatsApp directly via
 *  the Meta Cloud API, and enforces both the per-number resend cooldown
 *  and the rolling send-window cap. Never returns the code itself. */
export async function sendWhatsAppOtp(rawPhone: string, purpose: OtpPurpose): Promise<SendOtpResult> {
  const phone = normalizeWhatsAppNumber(rawPhone);
  if (!phone) {
    return { ok: false, status: 400, error: "Enter a valid 10-digit mobile number." };
  }

  // Resend cooldown and send-window cap stay scoped to the NUMBER, not the
  // purpose — deliberately: the point of both limits is "how many WhatsApp
  // messages can be fired at this phone", and a caller could otherwise
  // multiply their real budget by requesting codes for two different
  // purposes back to back.
  const windowStart = new Date(Date.now() - OTP_SEND_WINDOW_SECONDS * 1000);
  const recent = await prisma.phoneOtp.findMany({
    where: { phone, createdAt: { gte: windowStart } },
    orderBy: { createdAt: "desc" },
    take: OTP_MAX_SENDS_PER_WINDOW,
  });

  if (recent.length > 0) {
    const msSinceLast = Date.now() - recent[0].createdAt.getTime();
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (msSinceLast < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - msSinceLast) / 1000);
      return { ok: false, status: 429, error: `Please wait ${waitSec}s before requesting another code.` };
    }
  }
  if (recent.length >= OTP_MAX_SENDS_PER_WINDOW) {
    return {
      ok: false,
      status: 429,
      error: "Too many code requests for this number — please wait a while and try again.",
    };
  }

  const code = generateCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);
  const otp = await prisma.phoneOtp.create({
    data: { phone, purpose, codeHash: hashOtp(phone, code), expiresAt },
  });

  try {
    await sendPinnacleOtp(phone, code);
  } catch (err) {
    console.error("[whatsapp-otp] send failed", err instanceof Error ? err.message : err);
    // The code was never actually delivered — leaving the row behind would
    // just be a dead, unusable entry (harmless, but confusing to debug
    // later), so clean it up rather than let a verify attempt fail with a
    // misleading "expired" message for a code the user never received.
    await prisma.phoneOtp.delete({ where: { id: otp.id } }).catch(() => {});
    return { ok: false, status: 502, error: "Could not send the code right now. Please try again in a moment." };
  }

  return { ok: true };
}

export type VerifyOtpResult = { ok: true; phone: string } | { ok: false; status: number; error: string };

/** Checks `code` against the most recently sent OTP for `rawPhone`. Only
 *  ever compares against the latest row for that number, so requesting a
 *  new code structurally invalidates every earlier one — there's nothing
 *  to explicitly revoke. */
export async function verifyWhatsAppOtp(rawPhone: string, rawCode: string, purpose: OtpPurpose): Promise<VerifyOtpResult> {
  const phone = normalizeWhatsAppNumber(rawPhone);
  if (!phone) {
    return { ok: false, status: 400, error: "Enter a valid 10-digit mobile number." };
  }
  const code = rawCode.trim();
  if (!/^\d{4,8}$/.test(code)) {
    return { ok: false, status: 400, error: "Enter the code exactly as sent on WhatsApp." };
  }

  // R2-10: scoped to `purpose` — the most recent code sent for a DIFFERENT
  // surface is invisible here, even if it's still otherwise valid.
  const otp = await prisma.phoneOtp.findFirst({
    where: { phone, purpose },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) {
    return { ok: false, status: 400, error: "No pending code for this number — request a new one." };
  }
  if (otp.verified) {
    return { ok: false, status: 400, error: "That code has already been used — request a new one." };
  }
  if (otp.expiresAt.getTime() < Date.now()) {
    return { ok: false, status: 400, error: "That code has expired — request a new one." };
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, status: 429, error: "Too many incorrect attempts — request a new code." };
  }

  const supplied = Buffer.from(hashOtp(phone, code), "hex");
  const stored = Buffer.from(otp.codeHash, "hex");
  const matches = supplied.length === stored.length && crypto.timingSafeEqual(supplied, stored);

  if (!matches) {
    const updated = await prisma.phoneOtp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 } },
    });
    const remaining = OTP_MAX_ATTEMPTS - updated.attempts;
    return {
      ok: false,
      status: 400,
      error:
        remaining > 0
          ? `Incorrect code — ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
          : "Too many incorrect attempts — request a new code.",
    };
  }

  await prisma.phoneOtp.update({ where: { id: otp.id }, data: { verified: true, verifiedAt: new Date() } });
  return { ok: true, phone };
}
