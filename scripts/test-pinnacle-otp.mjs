/**
 * No-build manual test: fires a single WhatsApp OTP through Pinnacle using
 * plain Node fetch (no TypeScript / tsx / esbuild). Sends the SAME request
 * body as lib/pinnacle-whatsapp.ts#sendPinnacleOtp, so a green result here
 * proves the API key, `apikey` auth, phone-number id, `/messages` endpoint,
 * and the login_otp template all work end to end against Pinnacle's live API.
 *
 * Run (Node 20+; loads .env.local for the PINNACLE_* vars):
 *   node --env-file=.env.local scripts/test-pinnacle-otp.mjs +918019903465
 *
 * The recipient gets a normal "123456 is your verification code" message.
 * Nothing is written to the database.
 */
const to = process.argv[2];
if (!to) {
  console.error("Usage: node --env-file=.env.local scripts/test-pinnacle-otp.mjs +918019903465");
  process.exit(1);
}

const apiKey = process.env.PINNACLE_API_KEY;
const numberId = process.env.PINNACLE_WABA_NUMBER_ID;
const base = (process.env.PINNACLE_API_BASE_URL || "https://partnersv1.pinbot.ai").replace(/\/$/, "");
const version = process.env.PINNACLE_API_VERSION || "v3";
const path = process.env.PINNACLE_SEND_PATH || "messages";
const scheme = (process.env.PINNACLE_AUTH_SCHEME || "apikey").toLowerCase();
const template = process.env.PINNACLE_TPL_OTP || "login_otp";
const language = process.env.PINNACLE_TPL_OTP_LANGUAGE || "en";

if (!apiKey || !numberId) {
  console.error("❌ Missing env. PINNACLE_API_KEY:", apiKey ? "set" : "MISSING", "| PINNACLE_WABA_NUMBER_ID:", numberId ? "set" : "MISSING");
  console.error("   Add both to .env.local (copy the values from Vercel), then re-run.");
  process.exit(1);
}

const endpoint = `${base}/${version}/${numberId}/${path}`;
const code = "123456";
const toDigits = to.replace(/^\+/, "");

const headers = { "Content-Type": "application/json" };
if (scheme === "bearer") headers["Authorization"] = `Bearer ${apiKey}`;
else headers["apikey"] = apiKey;

// Button mode: "copy" (Authentication copy-code, default), "url" (dynamic
// URL button), or "none". Lets us probe a template whose button type we
// don't know yet.
const buttonMode = (process.env.PINNACLE_OTP_BUTTON || "copy").toLowerCase();
const components = [{ type: "body", parameters: [{ type: "text", text: code }] }];
if (buttonMode === "copy") {
  components.push({ type: "button", sub_type: "COPY_CODE", index: "0", parameters: [{ type: "coupon_code", coupon_code: code }] });
} else if (buttonMode === "url") {
  components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: process.env.PINNACLE_OTP_URL_SUFFIX || code }] });
}
// "none" → body only, no button component.

const body = {
  messaging_product: "whatsapp",
  recipient_type: "individual",
  to: toDigits,
  type: "template",
  template: {
    name: template,
    language: { code: language },
    components,
  },
};

// Safe key diagnostics — never prints the key, only its shape, to catch a
// stray quote/space vs. a genuinely wrong key.
const rawKey = process.env.PINNACLE_API_KEY || "";
const keyFlags = [];
if (/^["']|["']$/.test(rawKey)) keyFlags.push("HAS QUOTES");
if (/^\s|\s$/.test(rawKey)) keyFlags.push("HAS LEADING/TRAILING SPACE");
if (rawKey !== rawKey.trim()) keyFlags.push("NEEDS TRIM");

console.log("── Pinnacle OTP test ─────────────────────────────");
console.log("Endpoint :", endpoint);
console.log("Key      : length", rawKey.length, keyFlags.length ? `⚠️ ${keyFlags.join(", ")}` : "(no stray quotes/spaces)");
console.log("Auth     :", scheme === "bearer" ? "Authorization: Bearer …" : "apikey: …");
console.log("Template :", template, `(${language})`);
console.log("To       :", to);
console.log("──────────────────────────────────────────────────");

const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
const text = await res.text();

console.log("HTTP", res.status);
console.log("Response:", text);

if (res.ok) {
  console.log("✅ Pinnacle accepted the send. Check WhatsApp on", to);
} else {
  console.log("❌ Send rejected — the response above tells us what to fix (auth / endpoint / template).");
  process.exit(1);
}
