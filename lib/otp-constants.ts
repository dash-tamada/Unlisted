/**
 * WhatsApp OTP tuning knobs shared between the server-side OTP logic
 * (lib/whatsapp-otp.ts) and the client-side login forms
 * (components/public/LoginModal.tsx, app/staff/login/page.tsx) — kept in
 * one place with no server-only imports so both bundles can read the same
 * numbers instead of hardcoding matching literals twice and letting them
 * drift (e.g. the frontend's resend countdown disagreeing with the
 * backend's actual cooldown window).
 */

/** How many digits the generated code has. */
export const OTP_LENGTH = 6;

/** How long a sent code stays valid. */
export const OTP_TTL_SECONDS = 5 * 60; // 5 minutes

/** Wrong-code guesses allowed before a code is locked out and a fresh one is required. */
export const OTP_MAX_ATTEMPTS = 5;

/** Minimum wait between two sends to the same number — the frontend's
 *  "Resend in Ns" countdown and the backend's actual rate limit. */
export const OTP_RESEND_COOLDOWN_SECONDS = 45;

/** Rolling-window send cap, on top of the per-send cooldown above — stops
 *  someone from just waiting out the cooldown over and over to spam a
 *  number indefinitely. */
export const OTP_MAX_SENDS_PER_WINDOW = 5;
export const OTP_SEND_WINDOW_SECONDS = 15 * 60; // 15 minutes
