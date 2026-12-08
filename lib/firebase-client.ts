"use client";

import { initializeApp, getApps, getApp, type FirebaseOptions } from "firebase/app";
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from "firebase/auth";

// All NEXT_PUBLIC_* values are safe to ship to the browser — Firebase's web
// config is not a secret, access is governed server-side by Firebase Auth
// rules / the Admin SDK token verification, not by hiding these values.
const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function getFirebaseApp() {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

let recaptchaVerifier: RecaptchaVerifier | null = null;

/** Renders (or reuses) an invisible reCAPTCHA bound to the given container
 *  element id — required by Firebase before it will send an SMS, as its
 *  anti-abuse check. Must be called from the browser only. */
function getRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  if (recaptchaVerifier) return recaptchaVerifier;
  const auth = getAuth(getFirebaseApp());
  recaptchaVerifier = new RecaptchaVerifier(auth, containerId, { size: "invisible" });
  return recaptchaVerifier;
}

/** Kicks off Firebase's phone OTP flow — sends an SMS to `fullE164Phone`
 *  (e.g. "+919876543210") and returns a ConfirmationResult that `confirm()`
 *  is later called on with the code the participant typed in. */
export async function startPhoneOtp(fullE164Phone: string, recaptchaContainerId: string): Promise<ConfirmationResult> {
  const auth = getAuth(getFirebaseApp());
  const verifier = getRecaptchaVerifier(recaptchaContainerId);
  return signInWithPhoneNumber(auth, fullE164Phone, verifier);
}

/** Resets the cached reCAPTCHA widget — call this after a failed send so a
 *  retry gets a fresh challenge instead of reusing a spent/expired one. */
export function resetRecaptcha() {
  recaptchaVerifier?.clear();
  recaptchaVerifier = null;
}
