/** The Registrations activity form — a small Google-Forms-style builder.
 *
 *  The whole definition is stored as one JSON blob on
 *  Campaign.activityFormConfig. Nothing queries inside it, so JSON keeps the
 *  schema from growing a column per builder option, and a new option here
 *  needs no migration. Everything read out of the database goes through
 *  normalizeActivityFormConfig() below, so a blob written by an older
 *  version of the builder (or hand-edited) can never crash the panel or the
 *  public form. */

export const ACTIVITY_FIELD_TYPES = [
  { key: "TEXT", label: "Text", hint: "Single line of text" },
  { key: "NUMBER", label: "Number", hint: "Digits only" },
  { key: "LINK", label: "Link", hint: "A URL" },
  { key: "IMAGE", label: "Image", hint: "An image the participant uploads" },
] as const;

export type ActivityFieldType = (typeof ACTIVITY_FIELD_TYPES)[number]["key"];

export type ActivityFormField = {
  id: string;
  label: string;
  type: ActivityFieldType;
  /** Rendered with a red asterisk and blocked on submit when true. */
  required: boolean;
};

export type ActivityFormConfig = {
  /** Whether the participant's mobile number is confirmed by SMS OTP before
   *  the form is accepted. Deliberately part of this config rather than the
   *  campaign-wide Campaign.otpVerificationRequired, so switching it here
   *  never changes how an attached event's own flows behave. */
  otpRequired: boolean;
  /** An optional mark shown above the form. Separate from the background:
   *  organisers usually have one and not the other. */
  logo: {
    enabled: boolean;
    url: string | null;
  };
  background: {
    enabled: boolean;
    webUrl: string | null;
    mobileUrl: string | null;
  };
  fields: ActivityFormField[];
  confirmation: {
    enabled: boolean;
    message: string;
  };
};

/** Shown next to each upload slot so the organiser knows what to export
 *  before they open the file picker. */
export const LOGO_IMAGE_SPEC = {
  kind: "activityLogo" as const,
  label: "Logo",
  size: "512 × 512 px",
  hint: "Square · transparent PNG works best",
};

export const BACKGROUND_IMAGE_SPECS = {
  web: {
    kind: "activityBgWeb" as const,
    label: "Web / Desktop",
    size: "1920 × 1080 px",
    hint: "16:9 landscape · JPG or PNG",
  },
  mobile: {
    kind: "activityBgMobile" as const,
    label: "Mobile",
    size: "1080 × 1920 px",
    hint: "9:16 portrait · JPG or PNG",
  },
};

export const EMPTY_ACTIVITY_FORM: ActivityFormConfig = {
  otpRequired: true,
  logo: { enabled: false, url: null },
  background: { enabled: false, webUrl: null, mobileUrl: null },
  fields: [],
  confirmation: { enabled: false, message: "" },
};

export function isActivityFieldType(value: unknown): value is ActivityFieldType {
  return typeof value === "string" && ACTIVITY_FIELD_TYPES.some((t) => t.key === value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** Every read of Campaign.activityFormConfig goes through here. Anything
 *  unrecognised is dropped rather than trusted, so a malformed blob renders
 *  as an empty form instead of throwing. */
export function normalizeActivityFormConfig(value: unknown): ActivityFormConfig {
  const raw = (value ?? {}) as Record<string, unknown>;
  const logo = (raw.logo ?? {}) as Record<string, unknown>;
  const background = (raw.background ?? {}) as Record<string, unknown>;
  const confirmation = (raw.confirmation ?? {}) as Record<string, unknown>;
  const rawFields = Array.isArray(raw.fields) ? raw.fields : [];

  return {
    otpRequired: typeof raw.otpRequired === "boolean" ? raw.otpRequired : EMPTY_ACTIVITY_FORM.otpRequired,
    logo: {
      enabled: logo.enabled === true,
      url: str(logo.url),
    },
    background: {
      enabled: background.enabled === true,
      webUrl: str(background.webUrl),
      mobileUrl: str(background.mobileUrl),
    },
    fields: rawFields.flatMap((f) => {
      const field = (f ?? {}) as Record<string, unknown>;
      const label = typeof field.label === "string" ? field.label : "";
      const id = typeof field.id === "string" && field.id ? field.id : newActivityFieldId();
      if (!isActivityFieldType(field.type)) return [];
      return [{ id, label, type: field.type, required: field.required === true }];
    }),
    confirmation: {
      enabled: confirmation.enabled === true,
      message: typeof confirmation.message === "string" ? confirmation.message : "",
    },
  };
}

export function newActivityFieldId(): string {
  return `f_${Math.random().toString(36).slice(2, 9)}`;
}

/** Public URL a registration form is shared at — the same URL the QR code
 *  encodes. Short on purpose: it gets printed on standees and table tents. */
export function registrationFormPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/f/${code}`;
}

/** A form stops accepting submissions the moment its expiry passes. Null
 *  expiry means it stays open indefinitely. */
export function isRegistrationFormExpired(expiresAt: Date | string | null | undefined): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}
