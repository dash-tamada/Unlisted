import { withTimeout } from "./with-timeout";

/**
 * RichAutomate WhatsApp Business API client — sends the pre-approved
 * `login_otp` template (Authentication category, English) used by both
 * the storefront Customer login and the Staff login's WhatsApp OTP option
 * (see lib/whatsapp-otp.ts, which owns generating/storing/verifying the
 * code itself; this module only knows how to hand a code to RichAutomate).
 *
 * Endpoint/request shape is from RichAutomate's own published API
 * reference (richautomate.in/docs/api — "Send Template" endpoint), not
 * guessed:
 *   POST {base}/api/v1/send-template
 *   Authorization: Bearer <api key>
 *   { phone, template, language, variables: [...] }
 * `phone` is sent as digits only with the country code and no leading
 * "+" (e.g. "919876543210"), matching the example in their docs.
 *
 * The WABA ID (917561098070701) and Phone Number ID (1317630474759493)
 * given alongside the API key aren't part of this documented request body
 * — RichAutomate's docs tie a sender to the API key itself server-side, so
 * there's nothing to pass here for them. If a live send ever comes back
 * with an error suggesting otherwise, check the response body logged by
 * the catch block below (Vercel function logs) and adjust the payload —
 * this was built from documentation, not a confirmed live call, since
 * sending a real WhatsApp message isn't something to do without the API
 * key actually being configured.
 */

const DEFAULT_BASE_URL = "https://richautomate.in";
const SEND_TEMPLATE_PATH = "/api/v1/send-template";
const REQUEST_TIMEOUT_MS = 10_000;

function getApiKey(): string {
  const key = process.env.RICH_AUTOMATE_API_KEY;
  if (!key) throw new Error("RICH_AUTOMATE_API_KEY is not configured.");
  return key;
}

function getBaseUrl(): string {
  return (process.env.RICH_AUTOMATE_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function getTemplateName(): string {
  return process.env.RICH_AUTOMATE_OTP_TEMPLATE_NAME || "login_otp";
}

function getTemplateLanguage(): string {
  return process.env.RICH_AUTOMATE_OTP_TEMPLATE_LANGUAGE || "en";
}

/** Sends the `login_otp` WhatsApp template to `toE164` with `code` as the
 *  template's single {{1}} variable. Throws on any non-2xx response or
 *  network failure/timeout — callers decide how to surface that (see
 *  lib/whatsapp-otp.ts#sendWhatsAppOtp, which cleans up the OTP row it
 *  just created if this throws).
 *
 *  Never logs `code` — only the HTTP status and response body RichAutomate
 *  returns, which is the delivery-side detail worth seeing in Vercel logs
 *  when a send fails, not the secret itself. */
export async function sendWhatsAppOtpTemplate(toE164: string, code: string): Promise<void> {
  const apiKey = getApiKey();
  const phone = toE164.replace(/^\+/, "");

  let res: Response;
  try {
    res = await withTimeout(
      fetch(`${getBaseUrl()}${SEND_TEMPLATE_PATH}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          phone,
          template: getTemplateName(),
          language: getTemplateLanguage(),
          variables: [code],
        }),
      }),
      REQUEST_TIMEOUT_MS,
      "RichAutomate request timed out"
    );
  } catch (err) {
    throw new Error(`RichAutomate request failed: ${err instanceof Error ? err.message : "network error"}`);
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    console.error("[rich-automate] send-template failed", res.status, bodyText.slice(0, 500));
    throw new Error(`RichAutomate send-template failed with status ${res.status}`);
  }
}
