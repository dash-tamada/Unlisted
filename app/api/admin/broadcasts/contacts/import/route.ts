import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, broadcastOrganizationScope, CAPABILITIES } from "@/lib/permissions";
import { parseBroadcastContactImportWorkbook } from "@/lib/broadcast-contacts";

/**
 * Uploads a Campaign contact-list sheet (Name, Contact Number). This is the
 * "give an option to upload contacts" requirement — and per "Event partner
 * uploaded contacts need to update in master data sheet," it writes
 * straight into CompanyContact (the same table Master Data > Company Data
 * already reads), tagged with the uploader's own organizationId (null for a
 * Super Admin upload, exactly like today's Master Data import). See
 * CompanyContact.organizationId's own schema comment.
 *
 * Returns the parsed rows (not just a count) so the compose flow can add
 * them straight to this campaign's audience without a second round-trip —
 * unlike the Master Data Company Data import, which only ever needed a
 * success count because nothing downstream immediately used the rows.
 */
export async function POST(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  const allowedExt = [".xlsx", ".csv", ".xls"];
  const lowerName = file.name.toLowerCase();
  if (!allowedExt.some((ext) => lowerName.endsWith(ext))) {
    return NextResponse.json({ error: "File must be .xlsx or .csv" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = parseBroadcastContactImportWorkbook(buffer);
  if (!result.success) {
    return NextResponse.json({ error: "Validation failed", details: result.errors }, { status: 422 });
  }

  const scope = broadcastOrganizationScope(actor);
  // "__none__" is broadcastOrganizationScope's sentinel for "an org-scoped
  // actor with no real organizationId" — valid as a WHERE filter that can
  // never match a row, but never a value to actually WRITE (CompanyContact.
  // organizationId has a real foreign key to Organization; writing the
  // literal string "__none__" would just throw a FK violation). This
  // shouldn't normally happen (see requireOrganizationAccess's own comment
  // on the same edge case) — treat it as a hard denial rather than silently
  // tagging the row wrong.
  if (scope.restricted && scope.organizationId === "__none__") {
    return NextResponse.json({ error: "Your account isn't linked to an organization." }, { status: 403 });
  }
  const organizationId = scope.restricted ? scope.organizationId : null;
  const uploaderName = actor.kind === "platform-admin" ? actor.name ?? "Admin" : actor.staffUser.name;

  await prisma.companyContact.createMany({
    data: result.rows.map((r) => ({
      fullName: r.fullName || r.mobile,
      mobile: r.mobile,
      organizationId,
      sourceName: "Campaign contact upload",
      importedByName: `Campaign upload (${uploaderName})`,
    })),
  });

  return NextResponse.json({ success: true, count: result.rows.length, rows: result.rows });
}
