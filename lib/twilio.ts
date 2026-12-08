import Twilio from "twilio";

// Lazily created — importing this module shouldn't throw just because env
// vars aren't set yet (e.g. during build), only calling send/check should.
let client: ReturnType<typeof Twilio> | null = null;

function getClient() {
  if (client) return client;
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) {
    throw new Error("TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN are not configured.");
  }
  client = Twilio(sid, token);
  return client;
}

function getVerifyServiceSid(): string {
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!serviceSid) {
    throw new Error("TWILIO_VERIFY_SERVICE_SID is not configured.");
  }
  return serviceSid;
}

function getSmsFromNumber(): string {
  const from = process.env.TWILIO_SMS_FROM_NUMBER;
  if (!from) {
    throw new Error("TWILIO_SMS_FROM_NUMBER is not configured.");
  }
  return from;
}

/** Normalizes a mobile number to E.164 for WhatsApp sending — handles a
 *  number already in `+91XXXXXXXXXX` form, a bare 10-digit Indian number
 *  with no country code at all, and a 12-digit `91XXXXXXXXXX` missing only
 *  the leading `+`. Returns null when the input can't be confidently
 *  normalized (e.g. clearly not an Indian mobile number and not already
 *  E.164), so the caller can skip sending rather than guess. */
export function normalizeWhatsAppNumber(raw: string): string | null {
  const trimmed = (raw || "").trim();
  if (/^\+\d{8,15}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (/^91\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

/** Sends a plain transactional SMS with arbitrary text — e.g. the
 *  post-purchase "here's your ticket" message (see
 *  lib/tickets.ts#finalizePaidOrder). Deliberately separate from
 *  sendOtp/checkOtp above: those go through Twilio Verify, which can only
 *  ever send a one-time code in its own fixed template, never custom text.
 *  This uses Twilio's base Messages API instead, which needs its own
 *  outbound-capable phone number (TWILIO_SMS_FROM_NUMBER) — Verify's
 *  managed sending-number pool is reserved for Verify's own use and can't
 *  be reused here. */
export async function sendSms(toE164: string, body: string): Promise<void> {
  const twilio = getClient();
  const from = getSmsFromNumber();
  await twilio.messages.create({ to: toE164, from, body });
}

/** Sends a one-time code to the given E.164 number over SMS via Twilio
 *  Verify. Unlike WhatsApp, this needs no template approval or business
 *  display name review — Twilio Verify's SMS channel works out of the box
 *  once TWILIO_VERIFY_SERVICE_SID is set, since Verify manages its own
 *  sending numbers/pool for SMS automatically. */
export async function sendOtp(toE164: string): Promise<void> {
  const twilio = getClient();
  const serviceSid = getVerifyServiceSid();
  await twilio.verify.v2.services(serviceSid).verifications.create({
    to: toE164,
    channel: "sms",
  });
}

/** Checks a code the participant entered against the one Twilio sent.
 *  Returns true only when Twilio reports the code as "approved" (correct,
 *  unexpired, and not already used) — codes are single-use, so a repeat
 *  check with the same code will fail even if it was correct the first
 *  time. */
export async function checkOtp(toE164: string, code: string): Promise<boolean> {
  const twilio = getClient();
  const serviceSid = getVerifyServiceSid();
  const check = await twilio.verify.v2.services(serviceSid).verificationChecks.create({
    to: toE164,
    code,
  });
  return check.status === "approved";
}

/** Twilio error codes worth surfacing a friendlier message for, rather than
 *  a generic "something went wrong". See:
 *  https://www.twilio.com/docs/api/errors */
export function friendlyTwilioError(err: unknown): string | null {
  const code = (err as { code?: number } | null)?.code;
  switch (code) {
    case 60200:
      return "That doesn't look like a valid mobile number.";
    case 60203:
      return "Too many code requests for this number — please wait a few minutes and try again.";
    case 60202:
      return "Too many incorrect attempts — please request a new code.";
    case 20404:
    case 60404:
      return "That code has expired or was already used — request a new one.";
    default:
      return null;
  }
}
