import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

/**
 * Issues short-lived client upload tokens so the admin's browser can PUT
 * advertisement banner files straight to Vercel Blob, instead of routing the
 * raw file bytes through this Next.js API route.
 *
 * Why this exists: Serverless Functions (this route, like any other
 * app/api/** route) have a hard ~4.5MB request body limit enforced by the
 * platform itself, before our code ever runs — a 413 from that limit can't
 * be caught or turned into a friendly message server-side. Two admin-chosen
 * PNGs (e.g. a pair of 800×800 banners) can easily add up past that even
 * though our own MAX_SIZE_BYTES check (15MB per file) would happily allow
 * them. Uploading directly to Blob sidesteps the limit entirely, since the
 * file never passes through this function's body.
 *
 * NOT platform-admin-only, on purpose: despite the name, this same token
 * endpoint is reused by CompanySettingsPanel.tsx for an Event Partner's own
 * company logo upload (handleUploadUrl: "/api/advertisements/upload") — so
 * it must stay open to any authenticated admin/staff session, matching
 * plain requirePlatformAdminSession(). That's safe here specifically because this
 * route only ever hands back a short-lived Blob upload token and makes NO
 * database write and touches NO campaign/organization row — there's no
 * tenant data to scope. (Contrast with app/api/campaigns/[id]/media/route.ts,
 * which DOES write to a specific campaign and therefore DOES need
 * requireOrganizationAccess().) The Advertisement row itself — the thing
 * that actually publishes something to the platform homepage — is created
 * by a separate route, which is the one that should be platform-admin-only.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => {
        const session = await requirePlatformAdminSession();
        if (!session) throw new Error("Unauthorized");

        return {
          allowedContentTypes: ACCEPTED_IMAGE_TYPES,
          addRandomSuffix: true,
          maximumSizeInBytes: 15 * 1024 * 1024,
        };
      },
      onUploadCompleted: async () => {
        // No DB write here — the admin page creates the Advertisement row
        // itself (with both desktop + mobile URLs together) once both
        // uploads finish, via a normal JSON POST to /api/advertisements.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not prepare the upload." },
      { status: 400 }
    );
  }
}
