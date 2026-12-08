import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActor, CAPABILITIES, hasCapability } from "@/lib/permissions";
import { prismaErrorResponse } from "@/lib/prisma-error";

/** The signed-in Event Partner/Partner Admin's own company profile — spec
 *  section 2 (First Login - Company Setup) and section 17 (Company
 *  Settings). Deliberately has no [id] variant reachable by an org actor:
 *  "me" always resolves from the caller's own StaffUser.organizationId, so
 *  there is no id param an org actor could tamper with to read or edit a
 *  different organization's profile. A platform Admin managing OTHER
 *  organizations' profiles is a separate, Super-Admin-only surface (Phase 4
 *  — /api/organizations/[id]), not this route. */

const REQUIRED_STRING_FIELDS = ["contactName", "contactMobile", "contactEmail", "businessAddress", "city", "state", "pincode"] as const;

async function requireOrgActor(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor || actor.kind !== "staff" || !actor.staffUser.organizationId) {
    return { error: NextResponse.json({ error: "Not signed in as an Event Partner." }, { status: 401 }) } as const;
  }
  return { actor, organizationId: actor.staffUser.organizationId } as const;
}

export async function GET(req: NextRequest) {
  const auth = await requireOrgActor(req);
  if ("error" in auth) return auth.error;

  try {
    const org = await prisma.organization.findUnique({ where: { id: auth.organizationId } });
    if (!org) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    return NextResponse.json({ organization: org });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load your company profile.");
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireOrgActor(req);
  if ("error" in auth) return auth.error;
  if (!hasCapability(auth.actor, CAPABILITIES.MANAGE_TEAM)) {
    // Editing the company profile is treated as an org-management action —
    // gated on the same capability as adding/removing staff, since both are
    // "run the company" powers rather than "run a single event" powers.
    return NextResponse.json({ error: "You don't have permission to edit the company profile." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim();

  const optionalStringFields = [
    "logoUrl",
    "contactName",
    "contactMobile",
    "contactEmail",
    "businessAddress",
    "city",
    "state",
    "pincode",
    "website",
    "gstin",
    "gstLegalName",
    "gstRegisteredAddress",
    "gstState",
    "gstStateCode",
    "instagramUrl",
    "facebookUrl",
    "youtubeUrl",
    "supportEmail",
    "supportMobile",
    "defaultTermsAndConditions",
  ] as const;
  for (const field of optionalStringFields) {
    const value = body[field];
    if (typeof value === "string") data[field] = value.trim() || null;
    else if (value === null) data[field] = null;
  }

  if (typeof body.gstApplicable === "boolean") {
    data.gstApplicable = body.gstApplicable;
    // Turning GST off clears the GST-only fields rather than leaving stale
    // values an admin can no longer see or edit hanging around.
    if (!body.gstApplicable) {
      data.gstin = null;
      data.gstLegalName = null;
      data.gstRegisteredAddress = null;
      data.gstState = null;
      data.gstStateCode = null;
    }
  }

  // Event Partner Analytics: the partner's own Meta Pixel ID. Validated
  // strictly as digits-only (real Meta Pixel IDs are always a plain numeric
  // string, typically 15-16 digits) rather than reusing the generic
  // optionalStringFields loop above — this value is later interpolated as a
  // literal argument into an `fbq('init', ...)` call on every public
  // campaign page of theirs (see PartnerPixelTracker.tsx), so it is
  // deliberately never accepted as free-form text. `""` or `null` clears it
  // (partner had one, is removing it); anything else that isn't all-digits
  // is rejected outright rather than silently stripped or truncated.
  if (typeof body.metaPixelId === "string") {
    const trimmed = body.metaPixelId.trim();
    if (trimmed === "") {
      data.metaPixelId = null;
    } else if (/^\d{5,20}$/.test(trimmed)) {
      data.metaPixelId = trimmed;
    } else {
      return NextResponse.json(
        { error: "Meta Pixel ID must be numbers only (find it in Meta Events Manager -> Data Sources -> your Pixel)." },
        { status: 400 }
      );
    }
  } else if (body.metaPixelId === null) {
    data.metaPixelId = null;
  }

  try {
    const existing = await prisma.organization.findUnique({ where: { id: auth.organizationId } });
    if (!existing) return NextResponse.json({ error: "Organization not found" }, { status: 404 });

    // Determine, after this save, whether every required field (spec
    // section 2) is now present — and if the GST-applicable branch requires
    // its own required fields, those too. Only ever SETS
    // companySetupCompletedAt (once true, always true) — an admin editing
    // one field later, even leaving something blank by mistake, should
    // never silently re-lock event creation they were already using.
    const merged = { ...existing, ...data } as typeof existing;
    const requiredOk =
      typeof merged.name === "string" &&
      merged.name.trim().length >= 2 &&
      REQUIRED_STRING_FIELDS.every((f) => typeof merged[f] === "string" && (merged[f] as string).trim().length > 0) &&
      (!merged.gstApplicable || (merged.gstin && merged.gstLegalName && merged.gstRegisteredAddress && merged.gstState && merged.gstStateCode));

    if (requiredOk && !existing.companySetupCompletedAt) {
      data.companySetupCompletedAt = new Date();
    }

    const updated = await prisma.organization.update({ where: { id: auth.organizationId }, data });
    return NextResponse.json({ organization: updated, companySetupCompleted: !!updated.companySetupCompletedAt });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save your company profile.");
  }
}
