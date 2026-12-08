import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCustomerSession } from "@/lib/customer-auth";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

// 2MB. A profile photo is displayed at 96px on the page and 36px in the
// header, so anything larger is wasted bytes on someone's mobile data —
// this is a much tighter ceiling than the 5MB the event-facing images get.
const PROFILE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Issues short-lived Vercel Blob client upload tokens so a customer's
 * profile photo goes straight from their browser to Blob storage.
 *
 * Same reasoning as app/api/campaigns/[id]/media/upload-token/route.ts:
 * any app/api/** route handler has a hard ~4.5MB request body limit
 * imposed by Vercel before our code runs, and routing image bytes through
 * a handler burns that budget for no benefit. Only the small JSON token
 * exchange passes through this function.
 *
 * The URL is persisted separately, by the browser PATCHing ../profile with
 * { photoUrl } once the upload finishes — there's no onUploadCompleted DB
 * write here, matching every other client-upload route in this app (Blob's
 * completion webhook can't reach a local dev server anyway).
 */
export async function POST(req: NextRequest) {
  const session = await getCustomerSession(req);
  if (!session) {
    return NextResponse.json({ error: "Sign in to upload a photo." }, { status: 401 });
  }

  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        // The browser picks the pathname for a client upload, so this is
        // the only thing stopping a signed-in customer from writing into
        // another customer's prefix — or over an event's media. Pinning it
        // to their own session id is the whole isolation boundary.
        if (!pathname.startsWith(`customers/${session.id}/`)) {
          throw new Error("Invalid upload path for this account.");
        }
        return {
          allowedContentTypes: ACCEPTED_IMAGE_TYPES,
          addRandomSuffix: true,
          maximumSizeInBytes: PROFILE_PHOTO_MAX_BYTES,
        };
      },
      onUploadCompleted: async () => {
        // Intentionally empty — see doc comment above.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    // Only the specific, deliberately-thrown validation message above is
    // safe to hand back — anything else (a Blob API failure, a malformed
    // body) may carry internal detail, so it's logged server-side only.
    const message = err instanceof Error ? err.message : "";
    const isKnownValidationError = message === "Invalid upload path for this account.";
    if (!isKnownValidationError) console.error("[profile upload-token] Unexpected error", err);
    return NextResponse.json(
      { error: isKnownValidationError ? message : "Could not prepare the upload." },
      { status: 400 }
    );
  }
}
