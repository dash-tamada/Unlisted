import * as XLSX from "xlsx";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { normalizeImportedMobile } from "./validators";
import { normalizeWhatsAppNumber } from "./twilio";
import type { Actor } from "./permissions";
import { broadcastOrganizationScope } from "./permissions";

/**
 * Shared building blocks for the Campaign (WhatsApp broadcast) admin
 * section — audience assembly (upload / past-event buyers / existing
 * Master Data contacts) and visibility scoping. See
 * prisma/schema.prisma's WhatsAppBroadcast doc comment for why this feature
 * isn't named/modeled as another "Campaign", and CompanyContact.
 * organizationId's own comment for why a broadcast contact upload writes
 * into the SAME table Master Data's Company Data import already uses.
 */

// ---------------------------------------------------------------------------
// Contact-list upload (Name, Contact Number) — same shape as
// lib/company-contact-import.ts, deliberately simpler (only the two columns
// the spec asks for: "upload contacts there can download sample sheet (in
// sheet Name and contact number)"), and it's a distinct parser rather than
// reusing that file's because this one has no Age/Gender/Event Name/Source
// Name columns to also expect.
// ---------------------------------------------------------------------------

export type ParsedBroadcastContactRow = { fullName: string; mobile: string };

export type BroadcastContactParseResult =
  | { success: true; rows: ParsedBroadcastContactRow[] }
  | { success: false; errors: string[] };

const HEADER_ALIASES: Record<"fullName" | "mobile", string[]> = {
  fullName: ["name", "full name", "fullname"],
  mobile: ["contact", "contact number", "mobile", "mobile number", "phone", "phone number"],
};

function normalizeHeader(h: string): string {
  return String(h || "").trim().toLowerCase();
}

function matchColumn(headers: string[], key: keyof typeof HEADER_ALIASES): number {
  return headers.findIndex((h) => HEADER_ALIASES[key].includes(normalizeHeader(h)));
}

/** Parses an uploaded .xlsx/.csv broadcast contact list. Required columns:
 *  Name, Contact. Duplicate numbers within the same file are silently
 *  deduped (last name wins) rather than rejected — an uploaded list
 *  legitimately might have the same person twice. */
export function parseBroadcastContactImportWorkbook(buffer: Buffer): BroadcastContactParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return { success: false, errors: ["Could not read the uploaded file. Please upload a valid .xlsx or .csv file."] };
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { success: false, errors: ["The uploaded file has no sheets/data."] };

  const sheet = workbook.Sheets[sheetName];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, raw: false });
  if (!rows.length) return { success: false, errors: ["The uploaded file is empty."] };

  const headerRow = (rows[0] as unknown[]).map((h) => String(h ?? ""));
  const idxName = matchColumn(headerRow, "fullName");
  const idxMobile = matchColumn(headerRow, "mobile");

  const missing: string[] = [];
  if (idxName === -1) missing.push("Name");
  if (idxMobile === -1) missing.push("Contact");
  if (missing.length) {
    return {
      success: false,
      errors: [`Missing required column(s): ${missing.join(", ")}.`, "Expected header format: Name | Contact Number"],
    };
  }

  const errors: string[] = [];
  const byMobile = new Map<string, string>();
  const dataRows = rows.slice(1);

  dataRows.forEach((row, i) => {
    const rowNum = i + 2;
    const cells = row as unknown[];
    const isEmpty = !cells || cells.every((c) => String(c ?? "").trim() === "");
    if (isEmpty) return;

    const fullName = String(cells[idxName] ?? "").trim();
    const rawMobile = String(cells[idxMobile] ?? "").trim().replace(/[\s-]/g, "");
    const mobileCheck = normalizeImportedMobile(rawMobile);
    if (!mobileCheck.valid) {
      errors.push(
        `Row ${rowNum}: Contact is not a valid mobile number (found "${cells[idxMobile] ?? ""}"). Use 10 digits, with or without a +91 / 91 / 0 prefix.`
      );
      return;
    }
    byMobile.set(mobileCheck.value, fullName);
  });

  if (errors.length) return { success: false, errors };
  if (!byMobile.size) return { success: false, errors: ["No valid rows were found in the file."] };

  return { success: true, rows: Array.from(byMobile, ([mobile, fullName]) => ({ mobile, fullName })) };
}

/** Downloadable blank template for the Campaign contact-list upload —
 *  exactly the two columns the parser above requires. */
export function buildBroadcastContactSampleTemplateBuffer(): Buffer {
  const data = [
    ["Name", "Contact Number"],
    ["Ravi Kumar", "9876543210"],
    ["Anita Sharma", "9123456780"],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 24 }, { wch: 18 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Campaign Contacts Template");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

// ---------------------------------------------------------------------------
// Visibility scoping — the one place "which rows can this actor see" is
// computed for every Campaign broadcast route, so a route can never
// accidentally hand an Event Partner another partner's contacts/events/
// broadcasts by forgetting to filter. Mirrors lib/master-data.ts's
// deriveEventSource/buildCampaignRelationFilter pattern, but keyed off
// broadcastOrganizationScope() (lib/permissions.ts) instead of a query-
// string filter, since here the scope is who's LOGGED IN, not a Super
// Admin's own filter dropdown.
// ---------------------------------------------------------------------------

/** CompanyContact rows this actor may pick as broadcast audience: an
 *  org-scoped actor sees only their own organizationId's rows (their own
 *  uploads, whether from this feature or an admin-side Company Data
 *  import tagged to them); a platform admin sees everything — their own
 *  Master Data imports (organizationId null) AND every partner's. Since
 *  syncPaidOrderBuyerToCompanyContact (below) auto-inserts past ticket
 *  buyers into this same table, tagged with the promoted event's own
 *  organizationId, this same scoping is also what makes "search by mobile"
 *  find a past buyer without a separate "select events" step — an Event
 *  Partner only ever finds their own events' buyers this way, same as any
 *  other CompanyContact row. */
export function visibleCompanyContactsWhere(actor: Actor): Prisma.CompanyContactWhereInput {
  const scope = broadcastOrganizationScope(actor);
  if (!scope.restricted) return {};
  return { organizationId: scope.organizationId };
}

/** Past events this actor may pick from — both as an audience source
 *  ("select existing customer data from previous events") and as the
 *  promoted event a broadcast's Book Now button links to. Excludes
 *  standalone On Ground Activities (they're not sellable events, so
 *  "pick an event" wouldn't make sense for either use) and soft-deleted
 *  campaigns. */
export function visibleCampaignsWhere(actor: Actor): Prisma.CampaignWhereInput {
  const scope = broadcastOrganizationScope(actor);
  const base: Prisma.CampaignWhereInput = { standaloneActivity: false, deletedAt: null };
  if (!scope.restricted) return base;
  return { ...base, organizationId: scope.organizationId };
}

/** Distinct PAID-order buyers across MULTIPLE campaigns at once, normalized
 *  and deduped by number — the "select existing customer data from previous
 *  events by selecting events" audience source. Same normalization/dedup
 *  rule as lib/event-feedback.ts#getPaidBuyersForCampaign, generalized to
 *  many events in one query instead of one. Callers must have already
 *  confirmed every id in `campaignIds` is one this actor is allowed to see
 *  (visibleCampaignsWhere) — this function itself does no access check. */
export async function getPaidBuyersForCampaigns(campaignIds: string[]): Promise<{ mobile: string; name: string }[]> {
  if (campaignIds.length === 0) return [];
  const orders = await prisma.order.findMany({
    where: { campaignId: { in: campaignIds }, status: "PAID" },
    select: { buyerMobile: true, buyerName: true },
    orderBy: { createdAt: "asc" },
  });

  const byMobile = new Map<string, string>();
  for (const o of orders) {
    const normalized = normalizeWhatsAppNumber(o.buyerMobile);
    if (!normalized) continue;
    if (!byMobile.has(normalized)) byMobile.set(normalized, o.buyerName);
  }
  return Array.from(byMobile, ([mobile, name]) => ({ mobile, name }));
}

// ---------------------------------------------------------------------------
// Past-ticket-buyer -> Master Data sync. Requested directly: "past ticket
// buyers need to go to master contacts, from there search the contact" —
// so a buyer becomes findable in the Campaign broadcast's "Pick from
// existing / Master Data contacts" search box (and in the Master Data ->
// Company Data admin tab + its exports) without anyone having to
// re-upload them by hand. This is a REAL CompanyContact write, same table
// a Campaign contact-sheet upload or a Super Admin's own Master Data
// import already writes into — see CompanyContact.organizationId's doc
// comment in prisma/schema.prisma for why this is the one shared table.
// ---------------------------------------------------------------------------

/** Auto-syncs one PAID order's buyer into CompanyContact. Call this exactly
 *  once per order, from lib/tickets.ts#finalizePaidOrder — the single place
 *  an Order is ever moved to PAID (guarded there by an atomic conditional
 *  update, so a racing webhook + client-verify pair can't both get past
 *  that guard and call this twice for the same order). Best-effort: any
 *  failure here must never fail the surrounding checkout/webhook request,
 *  same reasoning as the SMS/WhatsApp confirmation sends right next to
 *  this call site — a buyer who successfully paid must never see their
 *  order fail because of a Master Data sync issue.
 *
 *  `organizationId` should be the PROMOTED EVENT's own organizationId
 *  (null for a Super-Admin-owned event, an Organization id for an Event
 *  Partner's) — exactly the column visibleCompanyContactsWhere already
 *  scopes searches on, so a partner only ever finds their own events'
 *  buyers, and a Super Admin finds everyone's, same as any other
 *  CompanyContact row.
 *
 *  Deduped by (organizationId, mobile) with a plain lookup rather than a DB
 *  unique constraint — CompanyContact intentionally allows legitimate
 *  duplicate rows from different upload batches/sources (see
 *  lib/customer-master.ts, which already dedupes by mobile at display
 *  time), so this only avoids creating a NEW duplicate every time the same
 *  person buys another ticket under the same organization; a purchase
 *  under a different organization's event correctly gets its own row,
 *  matching how every other row here is scoped. */
export async function syncPaidOrderBuyerToCompanyContact(order: {
  buyerName: string;
  buyerMobile: string;
  organizationId: string | null;
  campaignName: string;
}): Promise<void> {
  const mobile = normalizeWhatsAppNumber(order.buyerMobile);
  if (!mobile) return; // can't dedupe or search a buyer with no usable number — skip rather than store garbage

  const existing = await prisma.companyContact.findFirst({
    where: { organizationId: order.organizationId, mobile },
    select: { id: true },
  });
  if (existing) return;

  await prisma.companyContact.create({
    data: {
      fullName: order.buyerName,
      mobile,
      eventName: order.campaignName,
      organizationId: order.organizationId,
      sourceName: "Ticket buyer",
      importedByName: "Auto-synced from ticket purchase",
    },
  });
}

/** One-time backfill for orders that were already PAID before this sync
 *  existed — run once (e.g. from a scratch admin script or a one-off API
 *  route) rather than on every deploy. Groups every historical PAID order
 *  by (event's organizationId, normalized mobile) in application code —
 *  same reasoning/limitation as lib/customer-master.ts's own grouping — so
 *  a buyer who bought tickets to five past events under the same
 *  organization still gets exactly one backfilled CompanyContact row, not
 *  five. Skips any (organizationId, mobile) pair that already has a
 *  CompanyContact row (from a previous partial run, or because this
 *  buyer was already uploaded some other way), so it's safe to re-run. */
export async function backfillPastBuyersToCompanyContacts(): Promise<{ created: number; skipped: number }> {
  const orders = await prisma.order.findMany({
    where: { status: "PAID" },
    select: {
      buyerName: true,
      buyerMobile: true,
      createdAt: true,
      campaign: { select: { name: true, organizationId: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  type Key = string; // `${organizationId ?? ""}|${mobile}`
  const byKey = new Map<Key, { fullName: string; mobile: string; organizationId: string | null; eventName: string }>();
  for (const o of orders) {
    const mobile = normalizeWhatsAppNumber(o.buyerMobile);
    if (!mobile) continue;
    const organizationId = o.campaign.organizationId;
    const key: Key = `${organizationId ?? ""}|${mobile}`;
    if (!byKey.has(key)) {
      byKey.set(key, { fullName: o.buyerName, mobile, organizationId, eventName: o.campaign.name });
    }
  }

  const existingContacts = await prisma.companyContact.findMany({
    select: { organizationId: true, mobile: true },
  });
  const existingKeys = new Set(existingContacts.map((c) => `${c.organizationId ?? ""}|${c.mobile}`));

  let created = 0;
  let skipped = 0;
  for (const [key, row] of byKey) {
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }
    await prisma.companyContact.create({
      data: {
        fullName: row.fullName,
        mobile: row.mobile,
        eventName: row.eventName,
        organizationId: row.organizationId,
        sourceName: "Ticket buyer",
        importedByName: "Auto-synced from ticket purchase (backfill)",
      },
    });
    created++;
  }

  return { created, skipped };
}
