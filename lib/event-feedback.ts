import { prisma } from "./prisma";
import { normalizeWhatsAppNumber } from "./twilio";

/**
 * Shared types/helpers for the "Feedback & Messages" admin tab
 * (EventFeedbackForm / EventFeedbackResponse / EventCustomMessage — see
 * prisma/schema.prisma). Kept separate from lib/activity-form.ts on
 * purpose: that file's ActivityFormConfig backs a DIFFERENT feature
 * (Campaign.activityFormConfig / the standalone RegistrationForm builder),
 * which only supports TEXT/NUMBER/LINK/IMAGE fields and is public/org-owned
 * rather than campaign-scoped — see EventFeedbackForm's own doc comment for
 * why this feature needed its own model instead of extending that one.
 */

export const FEEDBACK_FIELD_TYPES = [
  { key: "TEXT", label: "Short Answer", hint: "A single line of free text" },
  { key: "RATING", label: "Rating (1–5)", hint: "Star rating from 1 to 5" },
  { key: "SINGLE_CHOICE", label: "Multiple Choice", hint: "Pick exactly one option" },
  { key: "MULTI_CHOICE", label: "Checkboxes", hint: "Pick any number of options" },
] as const;

export type FeedbackFieldType = (typeof FEEDBACK_FIELD_TYPES)[number]["key"];

export type FeedbackField = {
  id: string;
  type: FeedbackFieldType;
  label: string;
  required: boolean;
  /** SINGLE_CHOICE / MULTI_CHOICE only. */
  options?: string[];
};

export const MAX_FEEDBACK_FIELDS = 20;
export const MAX_FIELD_LABEL_LENGTH = 200;
export const MAX_OPTION_LENGTH = 150;
export const MIN_CHOICE_OPTIONS = 2;
export const MAX_TEXT_ANSWER_LENGTH = 2000;

/** The "Custom Message" composer's cap. Meta's real hard limit is 1,024
 *  characters for a template's entire RESOLVED body — and this template's
 *  body isn't just the typed message, it's "Hi {buyerName}, {message}\n\n-
 *  {organizerName}" (see lib/pinnacle-whatsapp.ts#sendPinnacleCustomMessage),
 *  so the typed message alone is capped well under 1,024 to leave room for
 *  the greeting and sign-off, however long the buyer's and organiser's
 *  names turn out to be. */
export const CUSTOM_MESSAGE_MAX_LENGTH = 900;

function isFeedbackFieldType(value: unknown): value is FeedbackFieldType {
  return typeof value === "string" && FEEDBACK_FIELD_TYPES.some((t) => t.key === value);
}

export function newFeedbackFieldId(): string {
  return `ff_${Math.random().toString(36).slice(2, 9)}`;
}

/** Defensive parse of EventFeedbackForm.fields, matching
 *  lib/activity-form.ts#normalizeActivityFormConfig's own approach: a
 *  hand-edited or older-shape JSON blob has each bad entry dropped rather
 *  than throwing, so a malformed row can never crash the builder or the
 *  public form. */
export function normalizeFeedbackFields(value: unknown): FeedbackField[] {
  const raw = Array.isArray(value) ? value : [];
  return raw.slice(0, MAX_FEEDBACK_FIELDS).flatMap((f): FeedbackField[] => {
    const field = (f ?? {}) as Record<string, unknown>;
    if (!isFeedbackFieldType(field.type)) return [];
    const label = typeof field.label === "string" ? field.label.slice(0, MAX_FIELD_LABEL_LENGTH) : "";
    const id = typeof field.id === "string" && field.id ? field.id : newFeedbackFieldId();
    const required = field.required === true;

    if (field.type === "SINGLE_CHOICE" || field.type === "MULTI_CHOICE") {
      const options = Array.isArray(field.options)
        ? field.options
            .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
            .map((o) => o.slice(0, MAX_OPTION_LENGTH))
        : [];
      return [{ id, type: field.type, label, required, options }];
    }
    return [{ id, type: field.type, label, required }];
  });
}

/** Distinct PAID-order buyers for a campaign, normalized to +91XXXXXXXXXX
 *  and deduped by number (a repeat buyer only ever gets one message). Powers
 *  both the feedback-form "send to all ticket purchasers" action and the
 *  Custom Message broadcast — both mean the same audience: everyone who
 *  actually holds a paid ticket to this event. */
export async function getPaidBuyersForCampaign(campaignId: string): Promise<{ mobile: string; name: string }[]> {
  const orders = await prisma.order.findMany({
    where: { campaignId, status: "PAID" },
    select: { buyerMobile: true, buyerName: true },
    orderBy: { createdAt: "asc" },
  });

  const byMobile = new Map<string, string>();
  for (const o of orders) {
    const normalized = normalizeWhatsAppNumber(o.buyerMobile);
    if (!normalized) continue; // can't message a number we can't normalize
    if (!byMobile.has(normalized)) byMobile.set(normalized, o.buyerName);
  }
  return Array.from(byMobile, ([mobile, name]) => ({ mobile, name }));
}

export type FeedbackAnswers = Record<string, string | string[]>;

/** Validates one respondent's answers against the form's field definitions
 *  — the server-side twin of the public page's own required-field checks,
 *  extended from app/api/public/forms/[code]/submit/route.ts's inline
 *  validation to cover RATING/SINGLE_CHOICE/MULTI_CHOICE. Returns either the
 *  normalized answers to store, or the first validation error found. */
export function validateFeedbackAnswers(
  fields: FeedbackField[],
  rawAnswers: Record<string, unknown>
): { ok: true; answers: FeedbackAnswers } | { ok: false; error: string } {
  const answers: FeedbackAnswers = {};

  for (const field of fields) {
    const raw = rawAnswers[field.id];
    const label = field.label || "A required question";

    if (field.type === "MULTI_CHOICE") {
      const options = field.options || [];
      const picked = Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === "string" && options.includes(v))
        : [];
      if (field.required && picked.length === 0) {
        return { ok: false, error: `${label} needs at least one answer.` };
      }
      answers[field.id] = picked;
      continue;
    }

    const value = typeof raw === "string" ? raw.trim() : "";
    if (field.required && !value) {
      return { ok: false, error: `${label} is required.` };
    }
    if (field.type === "TEXT" && value.length > MAX_TEXT_ANSWER_LENGTH) {
      return { ok: false, error: `${label} is too long.` };
    }
    if (field.type === "RATING" && value && !["1", "2", "3", "4", "5"].includes(value)) {
      return { ok: false, error: `${label} must be a rating from 1 to 5.` };
    }
    if (field.type === "SINGLE_CHOICE" && value && !(field.options || []).includes(value)) {
      return { ok: false, error: `${label} has an answer that isn't one of its options.` };
    }
    answers[field.id] = value;
  }

  return { ok: true, answers };
}

/** Public URL a feedback form is shared at — the link sent over WhatsApp
 *  (see lib/pinnacle-whatsapp.ts#sendPinnacleFeedbackInvite). Short and
 *  campaign-code-based, same idea as lib/activity-form.ts's
 *  registrationFormPublicUrl. */
export function feedbackFormPublicUrl(campaignCode: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/feedback/${campaignCode}`;
}
