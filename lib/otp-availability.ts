/**
 * Whether phone OTP can actually run in this deployment.
 *
 * OTP verification is a per-event toggle, but it only works if Firebase phone
 * auth is configured — the browser needs the NEXT_PUBLIC_* web config to send
 * the SMS, and the server needs the Admin SDK credentials to verify the token
 * that comes back. Either half missing means an admin can switch the toggle
 * on and every registration then fails at the "send code" step, with the
 * customer taking the hit for a misconfiguration nobody was told about.
 *
 * So the admin UI asks this at configuration time and warns before the toggle
 * is saved, instead of letting it fail silently in production.
 *
 * Deliberately checks presence only, not validity — proving the credentials
 * actually work would mean a live round trip to Firebase on every admin page
 * load. Catching "not set up at all", which is the realistic failure, is worth
 * far more than catching a typo'd key.
 */
export function isOtpConfigured(): boolean {
  const clientKeys = [
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  ];
  const adminKeys = [
    process.env.FIREBASE_PROJECT_ID,
    process.env.FIREBASE_CLIENT_EMAIL,
    process.env.FIREBASE_PRIVATE_KEY,
  ];

  // Both halves are required. Client-only would send the SMS but leave the
  // server unable to verify it; admin-only could verify a token the browser
  // can never obtain.
  return [...clientKeys, ...adminKeys].every((v) => typeof v === "string" && v.trim().length > 0);
}
