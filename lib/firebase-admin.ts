import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

let app: App | null = null;

function getFirebaseAdminApp(): App {
  if (app) return app;
  if (getApps().length) {
    app = getApps()[0];
    return app;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Private keys are stored in env vars with literal "\n" sequences (env
  // vars can't contain real newlines) — swap them back to real newlines,
  // otherwise the PEM key fails to parse.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY are not configured.");
  }

  app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  return app;
}

/** Verifies a Firebase phone-auth ID token from the client and returns the
 *  verified E.164 phone number it belongs to, or null if the token is
 *  invalid/expired/forged. This is the actual security check — the client
 *  can claim any phone number it wants in a request body, but it can only
 *  produce a token that verifies successfully here if Firebase itself
 *  confirmed that phone number via a real SMS code. */
export async function verifyFirebasePhoneToken(idToken: string): Promise<string | null> {
  try {
    const decoded = await getAuth(getFirebaseAdminApp()).verifyIdToken(idToken);
    return typeof decoded.phone_number === "string" ? decoded.phone_number : null;
  } catch {
    return null;
  }
}
