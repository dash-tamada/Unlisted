/**
 * No-build manual test: fires ONE of each of the three newly-approved
 * Pinnacle WhatsApp templates (feedback_form_invite, event_custom_message,
 * event_reminder) at a single recipient, using plain Node fetch — same
 * approach as scripts/test-pinnacle-otp.mjs. Sends the SAME request shape
 * as lib/pinnacle-whatsapp.ts's real send functions, so a green result here
 * proves the template names, placeholder counts, and (for event_reminder)
 * the "Get Directions" button all work end to end against Pinnacle's live
 * API — with realistic sample data, not real buyer/event data. Nothing is
 * written to the database; this bypasses the app entirely.
 *
 * Run (Node 18+; loads .env.local for the PINNACLE_* vars):
 *   node --env-file=.env.local scripts/test-new-templates.mjs <10-digit-mobile>
 *
 * Accepts either a bare 10-digit Indian mobile number (gets +91 prepended,
 * same as the rest of this app) or a full +91XXXXXXXXXX number.
 *
 * Each send is attempted independently — one failing (e.g. a template name
 * mismatch) doesn't stop the other two from being tried, and the summary at
 * the end says which of the three actually went through.
 */
let to = process.argv[2];
if (!to) {
  console.error("Usage: node --env-file=.env.local scripts/test-new-templates.mjs <10-digit-mobile>");
  process.exit(1);
}
if (!to.startsWith("+")) {
  const digits = to.replace(/\D/g, "");
  to = digits.length === 10 ? `+91${digits}` : `+${digits}`;
}

const apiKey = process.env.PINNACLE_API_KEY;
const numberId = process.env.PINNACLE_WABA_NUMBER_ID;
const base = (process.env.PINNACLE_API_BASE_URL || "https://partnersv1.pinbot.ai").replace(/\/$/, "");
const version = process.env.PINNACLE_API_VERSION || "v3";
const path = process.env.PINNACLE_SEND_PATH || "messages";
const scheme = (process.env.PINNACLE_AUTH_SCHEME || "apikey").toLowerCase();
const language = "en";

if (!apiKey || !numberId) {
  console.error("❌ Missing env. PINNACLE_API_KEY:", apiKey ? "set" : "MISSING", "| PINNACLE_WABA_NUMBER_ID:", numberId ? "set" : "MISSING");
  console.error("   Add both to .env.local (copy the values from Vercel), then re-run.");
  process.exit(1);
}

const endpoint = `${base}/${version}/${numberId}/${path}`;
const headers = { "Content-Type": "application/json" };
if (scheme === "bearer") headers["Authorization"] = `Bearer ${apiKey}`;
else headers["apikey"] = apiKey;

async function sendTemplate(label, template, components) {
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: to.replace(/^\+/, ""),
    type: "template",
    template: { name: template, language: { code: language }, components },
  };

  console.log(`\n── ${label} (template: ${template}) ──────────────────`);
  const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  console.log("HTTP", res.status);
  console.log("Response:", text);
  if (res.ok) {
    console.log(`✅ ${label} accepted.`);
    return true;
  }
  console.log(`❌ ${label} rejected — see response above.`);
  return false;
}

// 1. feedback_form_invite — the name you actually got approved under
//    (different from the code's default `event_feedback_invite`; set
//    PINNACLE_TPL_FEEDBACK_INVITE=feedback_form_invite in your env so the
//    real app uses this same name).
const feedbackTemplate = process.env.PINNACLE_TPL_FEEDBACK_INVITE || "feedback_form_invite";
const feedbackOk = await sendTemplate("Feedback form invite", feedbackTemplate, [
  {
    type: "body",
    parameters: [
      { type: "text", text: "Test User" },
      { type: "text", text: "Sunburn Festival 2026" },
      { type: "text", text: "https://example.com/feedback/8XK29D" },
    ],
  },
]);

// 2. event_custom_message — header (event name) + body (buyer name,
//    message, organiser sign-off).
const customTemplate = process.env.PINNACLE_TPL_CUSTOM_MESSAGE || "event_custom_message";
const customOk = await sendTemplate("Custom message", customTemplate, [
  { type: "header", parameters: [{ type: "text", text: "Sunburn Festival 2026" }] },
  {
    type: "body",
    parameters: [
      { type: "text", text: "Test User" },
      { type: "text", text: "This is a test of the Custom Message feature — everything looks good!" },
      { type: "text", text: "Sunburn Festival" },
    ],
  },
]);

// 3. event_reminder — static header (no variable), 3 body vars, and the
//    "Get Directions" dynamic-URL button (suffix = a sample campaign code).
const reminderTemplate = process.env.PINNACLE_TPL_EVENT_REMINDER || "event_reminder";
const reminderOk = await sendTemplate("Event reminder", reminderTemplate, [
  {
    type: "body",
    parameters: [
      { type: "text", text: "Test User" },
      { type: "text", text: "Sunburn Festival 2026" },
      { type: "text", text: "in 24 hours (5 September 2026, 6:00 PM)" },
    ],
  },
  { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "8XK29D" }] },
]);

console.log("\n──────────────────────────────────────────────────");
console.log("Summary — sent to", to);
console.log("  Feedback form invite :", feedbackOk ? "✅ sent" : "❌ failed");
console.log("  Custom message       :", customOk ? "✅ sent" : "❌ failed");
console.log("  Event reminder       :", reminderOk ? "✅ sent" : "❌ failed");

if (!feedbackOk || !customOk || !reminderOk) process.exit(1);
