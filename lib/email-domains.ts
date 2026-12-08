/**
 * Free/consumer email providers blocked on the event registration form —
 * the corporate email field exists specifically to collect a work email,
 * so a personal Gmail/Yahoo/Outlook address defeats the point. Not
 * exhaustive (nothing is), but covers the large mainstream providers.
 */
export const FREE_EMAIL_DOMAIN_BLOCKLIST = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.co.uk",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
  "zoho.com",
  "rediffmail.com",
  "mail.com",
  "gmx.com",
  "yandex.com",
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isCorporateEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) return false;
  const domain = trimmed.split("@")[1] || "";
  return !FREE_EMAIL_DOMAIN_BLOCKLIST.includes(domain);
}

// Intentionally loose: only checks that "linkedin" appears somewhere in
// what was entered — not a full profile-URL shape (no https://, /in/,
// domain structure, etc. required). Case-insensitive, unanchored.
export const LINKEDIN_URL_REGEX = /linkedin/i;
