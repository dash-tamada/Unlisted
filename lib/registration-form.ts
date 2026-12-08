// Field-type catalog + parsing for the Event Registration form builder
// (Campaign.eventCustomFields). An organizer building a REGISTRATION event adds
// fields of their own choice — each with a label, a type, and a "mandatory"
// flag. Kept import-free (no prisma/server-only deps) so both the admin builder
// (client) and the public form can import the types.

export const REGISTRATION_FIELD_TYPES = [
  { key: "TEXT", label: "Text", hint: "Single line of text" },
  { key: "NUMBER", label: "Number", hint: "Digits only" },
  { key: "EMAIL", label: "Email", hint: "An email address" },
  { key: "PHONE", label: "Phone", hint: "A phone number" },
  { key: "DATE", label: "Date", hint: "A calendar date" },
  { key: "LINK", label: "Link", hint: "A URL" },
] as const;

export type RegistrationFieldType = (typeof REGISTRATION_FIELD_TYPES)[number]["key"];

export type RegistrationFormField = {
  id: string;
  label: string;
  type: RegistrationFieldType;
  /** Rendered with a red asterisk and blocked on submit when true. */
  required: boolean;
};

export function isRegistrationFieldType(value: unknown): value is RegistrationFieldType {
  return typeof value === "string" && REGISTRATION_FIELD_TYPES.some((t) => t.key === value);
}

export function newRegistrationFieldId(): string {
  return `f_${Math.random().toString(36).slice(2, 10)}`;
}

/** Parse Campaign.eventCustomFields JSON into typed fields. Back-compat: rows
 *  saved before types existed are `{id,label,required}` with no `type` — those
 *  default to TEXT. Fields with no label are dropped. */
export function normalizeRegistrationFields(value: unknown): RegistrationFormField[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((f) => {
    const field = (f ?? {}) as Record<string, unknown>;
    const label = typeof field.label === "string" ? field.label.trim() : "";
    if (!label) return [];
    const id = typeof field.id === "string" && field.id ? field.id : newRegistrationFieldId();
    const type = isRegistrationFieldType(field.type) ? field.type : "TEXT";
    return [{ id, label, type, required: field.required === true }];
  });
}

/** Validate one submitted value against a field's type. Returns an error
 *  message, or null when valid. Empty values are allowed here — the required
 *  check is separate. */
export function validateRegistrationValue(field: RegistrationFormField, raw: string): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  switch (field.type) {
    case "NUMBER":
      return /^-?\d+(\.\d+)?$/.test(value) ? null : `${field.label} must be a number.`;
    case "EMAIL":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : `${field.label} must be a valid email.`;
    case "PHONE":
      return /^[+\d][\d\s-]{6,}$/.test(value) ? null : `${field.label} must be a valid phone number.`;
    case "LINK":
      return /^https?:\/\/.+/i.test(value) ? null : `${field.label} must start with http:// or https://`;
    case "DATE":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : `${field.label} must be a valid date.`;
    default:
      return null;
  }
}
