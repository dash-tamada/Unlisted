import { z } from "zod";
import { isCorporateEmail } from "./email-domains";

// Strictly: exactly 10 digits, numbers only. Rejects alphabets, spaces,
// special characters, alphanumeric mixes, and wrong lengths by construction.
export const RAW_MOBILE_REGEX = /^\d{10}$/;

export function normalizeMobile(raw: string): { valid: boolean; value: string } {
  const trimmed = (raw || "").trim();
  if (!RAW_MOBILE_REGEX.test(trimmed)) {
    return { valid: false, value: trimmed };
  }
  return { valid: true, value: `+91${trimmed}` };
}

/**
 * Import-tolerant mobile parsing, for spreadsheets rather than form input.
 *
 * A guest list exported from a phone, a CRM or typed off a paper register
 * carries the same number in several shapes — "+91 98765 43210",
 * "919876543210", "09876543210", "98765 43210" — and all of them mean the
 * same subscriber. The public registration form still uses the strict
 * 10-digit normalizeMobile() above, because there the user is typing and a
 * strict rule is a better prompt; an uploaded file is not something we can
 * ask to be retyped.
 *
 * A prefix is only stripped when the LENGTH proves it is one: "9198765432"
 * is itself a perfectly valid 10-digit Indian mobile, so a leading "91" is
 * only dropped from a 12-digit string. Everything ends up in the same
 * stored +91XXXXXXXXXX format as every other mobile in this codebase.
 */
export function normalizeImportedMobile(raw: string): { valid: boolean; value: string } {
  let text = String(raw ?? "").trim();

  // Excel hands back a wide numeric cell as "9.87654321E+9" when the column
  // is too narrow or explicitly formatted as a number. Recover the digits
  // rather than failing the row on a display artifact.
  if (/^\d(\.\d+)?e\+?\d+$/i.test(text)) {
    const n = Number(text);
    if (Number.isFinite(n)) text = n.toFixed(0);
  }

  let digits = text.replace(/\D/g, "");

  if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  return normalizeMobile(digits);
}

export const registrationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name is too long"),
  mobile: z
    .string()
    .trim()
    .regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
  // Firebase phone-auth ID token — proves the participant actually received
  // and entered the SMS code Firebase sent, verified server-side against
  // Firebase itself (not just trusted from the client). Only required when
  // the campaign has otpVerificationRequired on; the route enforces that
  // conditionally since it depends on campaign config, not just payload shape.
  idToken: z.string().trim().optional(),
  // Dual-Screen Spin Wheel — set only when registration started from
  // scanning a WheelDisplaySession's QR code (see lib/wheel-display.ts).
  // Absent for every plain mobile-only registration, which is every
  // registration on a campaign with externalScreenEnabled off.
  displaySessionId: z.string().trim().optional(),
});

export const campaignNameSchema = z.object({
  name: z.string().trim().min(3, "Campaign name must be at least 3 characters").max(120),
});

export const questionRowSchema = z.object({
  text: z.string().trim().min(1),
  optionA: z.string().trim().min(1),
  optionB: z.string().trim().min(1),
  optionC: z.string().trim().min(1),
  optionD: z.string().trim().min(1),
  correct: z.enum(["A", "B", "C", "D"]),
});

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/jpg"];
export const ACCEPTED_VIDEO_TYPES = ["video/mp4"];
export const ACCEPTED_AUDIO_TYPES = ["audio/mpeg", "audio/mp3"];
export const ACCEPTED_MEDIA_TYPES = [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_VIDEO_TYPES];

// --- Staff (Walk-in Desk / QR Scanner accounts) ---------------------------

// "PARTNER" is accepted here for backwards compatibility with any
// in-flight client code still sending it, but is normalized to
// "EVENT_PARTNER" by the route before it ever reaches the database — see
// prisma/migrations/20260810120000_add_partner_ticketing_analytics_foundation
// for the same rename applied to existing rows.
export const staffCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  mobile: z.string().trim().regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
  role: z.enum(["STAFF", "ADMIN", "EVENT_PARTNER", "PARTNER_ADMIN", "GATE_STAFF", "PARTNER"]).default("STAFF"),
  // Only meaningful when role is "STAFF" — see StaffUser.permissions.
  permissions: z.array(z.string()).optional(),
  // Only meaningful when role is "GATE_STAFF" — which campaign + gate(s)
  // this account may scan for. Both required together at the API layer
  // when role is GATE_STAFF (a gate scanner with no assigned gates can't
  // do anything, so the route rejects that combination rather than saving
  // a useless account).
  campaignId: z.string().trim().optional(),
  gateIds: z.array(z.string()).optional(),
});

export const staffLoginSchema = z.object({
  // Firebase phone-auth ID token — same verification model as the
  // storefront Customer login and event registration OTP flows.
  idToken: z.string().trim().min(1, "Verification session expired — please request a new code."),
});

// --- Walk-in Data Collection ------------------------------------------------

export const walkInSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(80),
  mobile: z.string().trim().regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  // Answers to the campaign's admin-defined walkInCustomFields, keyed by field id.
  customFields: z.record(z.string(), z.string().max(500)).optional(),
});

// --- Event Registration -----------------------------------------------------

export const eventCustomFieldDefSchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1, "Field label is required").max(80),
  required: z.boolean().default(false),
});

export const eventRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(80),
  mobile: z.string().trim().regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
  // REGISTRATION events: party size the registrant is registering. The route
  // further caps this at Campaign.eventMaxAttendeesPerRegistration. Defaults to
  // 1 (ticketed/older clients that never send it).
  attendeeCount: z.number().int().min(1).max(1000).optional(),
  age: z.number().int().min(1).max(120).optional().nullable(),
  // Optional by default (Aug 2026) — the registration form no longer asks
  // for a corporate email out of the box; an event that wants to collect
  // one instead defines it as an admin-configured custom field (see
  // eventCustomFields below), which isn't restricted to work-domain
  // addresses. Still validated as a real email — and, when it looks like a
  // work address was actually provided, still checked against the
  // free-provider blocklist — for any client that still sends one (a
  // stale cached build, or a future admin toggle that brings the field
  // back).
  corporateEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .refine(isCorporateEmail, "Please use your corporate/work email address, not a personal one (Gmail, Yahoo, Outlook, etc.)")
    .optional()
    .or(z.literal("")),
  // LinkedIn field removed from the registration form (Aug 2026) — kept
  // optional here (rather than deleted outright) so any still-cached old
  // client build that sends it doesn't fail validation.
  linkedinUrl: z.string().trim().optional(),
  customFields: z.record(z.string(), z.string().max(500)).optional(),
  // Firebase phone-auth ID token. OTP verification was removed platform-wide
  // (Aug 2026) — the route no longer requires or checks this, kept optional
  // only so a stale cached client that still sends one doesn't fail
  // validation.
  idToken: z.string().trim().optional(),
  // Tracking Link attribution (gvlink) captured client-side — validated
  // server-side against this campaign before it's stored (see the register
  // route). Optional: most registrations have no tracking-link attribution.
  trackingLinkId: z.string().trim().max(40).optional(),
});

export const checkinSchema = z.object({
  code: z.string().trim().min(4).max(40),
});

// --- Registration approval workflow -----------------------------------------

export const registrationDecisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});

// --- Admin-managed ad carousel -----------------------------------------------

export const ADVERTISEMENT_PLACEMENTS = [
  "TOP",
  "AFTER_BROWSE_VIBE",
  "SCENES_WORTHY_ART",
  "AFTER_LIVE",
  "AFTER_UPCOMING",
  "EVENT_DETAILS",
] as const;

export const advertisementUpdateSchema = z.object({
  linkUrl: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")).or(z.null()),
  title: z.string().trim().max(120).optional().or(z.literal("")).or(z.null()),
  active: z.boolean().optional(),
  placement: z.enum(ADVERTISEMENT_PLACEMENTS).optional(),
});

// --- Storefront customer login (phone OTP) -----------------------------------

export const customerLoginSchema = z.object({
  idToken: z.string().trim().min(1, "Verification session expired — please request a new code."),
});

// --- WhatsApp OTP login (Meta Cloud API, direct) -----------------------------
// Shared by both login surfaces: app/api/public/auth/whatsapp-otp/* (Customer)
// and app/api/staff/whatsapp-otp/* (Staff) — see lib/whatsapp-otp.ts.

export const whatsappOtpSendSchema = z.object({
  mobile: z.string().trim().regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
});

export const whatsappOtpVerifySchema = z.object({
  mobile: z.string().trim().regex(RAW_MOBILE_REGEX, "Enter exactly 10 digits, numbers only"),
  code: z.string().trim().regex(/^\d{4,8}$/, "Enter the code exactly as sent on WhatsApp."),
});

