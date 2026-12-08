import { NextRequest, NextResponse } from "next/server";
import { authorizeCapability, broadcastOrganizationScope, CAPABILITIES } from "@/lib/permissions";
import { backfillPastBuyersToCompanyContacts } from "@/lib/broadcast-contacts";

/**
 * One-time (but safely re-runnable) backfill: writes every already-PAID
 * ticket order's buyer into CompanyContact, so past buyers who paid before
 * lib/tickets.ts#finalizePaidOrder started auto-syncing new ones become
 * findable in the Campaign broadcast's "Pick from existing / Master Data
 * contacts" search box too — see lib/broadcast-contacts.ts#
 * backfillPastBuyersToCompanyContacts for the actual grouping/dedup logic.
 *
 * Platform-admin only (Super Admin / ADMIN / the platform NextAuth
 * session) — deliberately NOT gated the normal per-organization way,
 * because this scans and writes EVERY organization's past orders in one
 * pass, not just the caller's own. An Event Partner triggering "sync my
 * buyers" doesn't make sense as a per-org action the way contact upload
 * does, so there's no scoped variant of this route.
 */
export async function POST(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const scope = broadcastOrganizationScope(actor);
  if (scope.restricted) {
    return NextResponse.json({ error: "Only a Super Admin can run this sync." }, { status: 403 });
  }

  const result = await backfillPastBuyersToCompanyContacts();
  return NextResponse.json(result);
}
