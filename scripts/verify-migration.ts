/**
 * Schema/migration consistency check — run with `npm run verify:migration`.
 *
 * Prisma does not verify that a hand-written migration actually matches
 * schema.prisma. It happily generates a client from the schema and applies
 * whatever SQL is in the migration folder, and any disagreement between the
 * two only surfaces at runtime, in production, as a column-does-not-exist
 * error on a query the type-checker was perfectly happy with.
 *
 * This script parses both and asserts every field and model added by the GST
 * and coupons migration exists on both sides — the specific failure mode that
 * hand-writing a migration invites.
 *
 * Deliberately narrow: it checks the tables and columns this feature
 * introduced, rather than trying to be a general-purpose schema differ (which
 * is a real tool, not a 150-line script, and would fail confusingly on the
 * pre-existing migrations it doesn't fully model).
 */

import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..");
const schemaText = fs.readFileSync(path.join(ROOT, "prisma/schema.prisma"), "utf8");

// Both GST migrations are read as one stream. The second one moves the seller
// identity from Campaign to SiteSettings, so the final shape is only correct
// when they're considered together — checking either in isolation would
// report fields as missing that the other one adds or removes.
const MIGRATIONS = [
  "20260812090000_add_gst_and_discount_coupons",
  "20260812140000_move_gst_identity_to_site_settings",
  "20260812170000_event_level_gst_rates",
  "20260812200000_add_event_seating_layout",
];
const migrationText = MIGRATIONS.map((m) =>
  fs.readFileSync(path.join(ROOT, `prisma/migrations/${m}/migration.sql`), "utf8")
).join("\n");

/** Columns a later migration drops — subtracted from the "added" set so a
 *  column that was added and then deliberately removed isn't reported as
 *  drift against the schema. */
function droppedColumns(table: string): Set<string> {
  const dropped = new Set<string>();
  const blocks = migrationText.matchAll(new RegExp(`ALTER TABLE "${table}"\\n([\\s\\S]*?);`, "gm"));
  for (const b of blocks) {
    for (const m of b[1].matchAll(/DROP COLUMN "([^"]+)"/g)) dropped.add(m[1]);
  }
  return dropped;
}

const failures: string[] = [];
let checks = 0;

/** Extracts the field names declared on a model block in schema.prisma. */
function schemaModelFields(model: string): Set<string> {
  const match = schemaText.match(new RegExp(`\\nmodel ${model} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) {
    failures.push(`Model ${model} not found in schema.prisma`);
    return new Set();
  }
  const fields = new Set<string>();
  for (const rawLine of match[1].split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
    const name = line.split(/\s+/)[0];
    if (name) fields.add(name);
  }
  return fields;
}

/** Columns that SURVIVE across all the migrations: everything added by an
 *  ALTER TABLE, minus anything a later one drops again. */
function migrationAddedColumns(table: string): Set<string> {
  const cols = new Set<string>();
  const blocks = migrationText.matchAll(new RegExp(`ALTER TABLE "${table}"\\n([\\s\\S]*?);`, "gm"));
  for (const b of blocks) {
    for (const m of b[1].matchAll(/ADD COLUMN "([^"]+)"/g)) cols.add(m[1]);
  }
  for (const dropped of droppedColumns(table)) cols.delete(dropped);
  return cols;
}

/** Columns in a CREATE TABLE the migration introduces. */
function migrationCreatedColumns(table: string): Set<string> {
  const cols = new Set<string>();
  const blockMatch = migrationText.match(new RegExp(`CREATE TABLE "${table}" \\(([\\s\\S]*?)\\n\\);`, "m"));
  if (!blockMatch) {
    failures.push(`CREATE TABLE "${table}" not found in the migration`);
    return cols;
  }
  for (const m of blockMatch[1].matchAll(/^\s*"([^"]+)"/gm)) cols.add(m[1]);
  return cols;
}

function expectColumns(label: string, declared: Set<string>, actual: Set<string>) {
  for (const field of declared) {
    checks++;
    if (!actual.has(field)) failures.push(`${label}: "${field}" is in schema.prisma but the migration never creates it`);
  }
  for (const col of actual) {
    checks++;
    if (!declared.has(col)) failures.push(`${label}: column "${col}" is created by the migration but is not in schema.prisma`);
  }
}

// --------------------------------------------------------------------------
// Columns added to existing tables. Only the NEW fields are compared — the
// pre-existing ones aren't in this migration and shouldn't be.
// --------------------------------------------------------------------------
// Campaign owns the event's TAX TREATMENT: the rate, pricing mode, SAC code
// and place of supply.
const CAMPAIGN_NEW = [
  "cgstRateBp", "sgstRateBp", "priceIncludesGst", "hsnSacCode",
  "placeOfSupplyCode", "placeOfSupplyName",
];

// SiteSettings owns only the invoicing ENTITY's identity — no rates.
const SITE_SETTINGS_NEW = ["gstEnabled", "gstin", "gstLegalName", "invoicePrefix", "invoiceSequence"];

const TICKET_TYPE_NEW = ["gstEnabled", "cgstRateBp", "sgstRateBp", "priceIncludesGst", "hsnSacCode"];
const ORDER_NEW = [
  "grossListedPaise", "discountPaise", "taxableValuePaise", "cgstRateBp", "sgstRateBp",
  "cgstAmountPaise", "sgstAmountPaise", "totalPaise", "gstApplied", "priceIncludedGst",
  "hsnSacCode", "placeOfSupplyCode", "placeOfSupplyName", "sellerGstin",
  "invoiceNumber", "invoiceSeq", "invoicedAt", "couponId", "couponCode",
];

for (const [table, expected] of [
  ["Campaign", CAMPAIGN_NEW],
  ["SiteSettings", SITE_SETTINGS_NEW],
  ["TicketType", TICKET_TYPE_NEW],
  ["Order", ORDER_NEW],
] as const) {
  const schemaFields = schemaModelFields(table);
  const migrationCols = migrationAddedColumns(table);

  for (const field of expected) {
    checks++;
    if (!schemaFields.has(field)) failures.push(`${table}.${field} is missing from schema.prisma`);
    checks++;
    if (!migrationCols.has(field)) failures.push(`${table}.${field} is missing from the migration`);
  }

  // Anything the migration adds that isn't on the expected list means the two
  // drifted apart since this script was written.
  for (const col of migrationCols) {
    checks++;
    if (!expected.includes(col as never)) failures.push(`${table}: migration adds unexpected column "${col}"`);
  }
}

// --------------------------------------------------------------------------
// New tables — compared field-for-field, ignoring Prisma relation fields
// (which are virtual and produce a foreign-key column, not a column of their
// own name).
// --------------------------------------------------------------------------
const RELATION_FIELDS: Record<string, string[]> = {
  Coupon: ["campaign", "createdByStaff", "ticketTypes", "phases", "redemptions", "orders"],
  CouponTicketType: ["coupon", "ticketType"],
  CouponTicketPhase: ["coupon", "ticketPhase"],
  CouponRedemption: ["coupon", "campaign", "order", "customer"],
  EventLayout: ["campaign", "elements"],
  EventLayoutElement: ["layout", "ticketType", "gate"],
};

for (const [model, relations] of Object.entries(RELATION_FIELDS)) {
  const declared = schemaModelFields(model);
  for (const r of relations) declared.delete(r);
  expectColumns(model, declared, migrationCreatedColumns(model));
}

// --------------------------------------------------------------------------
// Structural guarantees the feature depends on. Each of these is load-bearing
// somewhere in the application, and losing one would fail silently.
// --------------------------------------------------------------------------
const REQUIRED_SQL: [string, string][] = [
  [
    "unique index on Order.invoiceNumber",
    `CREATE UNIQUE INDEX "Order_invoiceNumber_key" ON "Order"("invoiceNumber")`,
  ],
  [
    "unique index on Coupon(campaignId, code)",
    `CREATE UNIQUE INDEX "Coupon_campaignId_code_key" ON "Coupon"("campaignId", "code")`,
  ],
  [
    // The DB-level guarantee that one order can never claim a coupon twice.
    "unique index on CouponRedemption.orderId",
    `CREATE UNIQUE INDEX "CouponRedemption_orderId_key" ON "CouponRedemption"("orderId")`,
  ],
  [
    // Without this, existing paid orders would report zero revenue in every
    // paise-denominated report.
    "backfill of paise columns for pre-existing orders",
    `UPDATE "Order" SET`,
  ],
  [
    // The settings row is normally created lazily by the app; the carry-over
    // in the second migration needs it to already exist.
    "creation of the SiteSettings singleton row",
    `INSERT INTO "SiteSettings"`,
  ],
  [
    // The global series must start above every number any per-campaign
    // counter had already issued, or the next invoice reuses a number that
    // is already on a customer's invoice.
    "invoice sequence carried forward as a MAX, not reset",
    `GREATEST(`,
  ],
  [
    // Rates were on SiteSettings for one migration; they must be copied down
    // onto every event before being dropped, or a live event would silently
    // start selling untaxed.
    "platform rate defaults carried down onto every campaign",
    `UPDATE "Campaign" SET`,
  ],
  [
    // One layout per event. Without this a double-submitted "Enable Layout"
    // could create two competing maps for the same campaign.
    "unique index on EventLayout.campaignId",
    `CREATE UNIQUE INDEX "EventLayout_campaignId_key" ON "EventLayout"("campaignId")`,
  ],
  [
    // SET NULL, never CASCADE: deleting a ticket type must not delete the
    // shape the admin drew, and must not leave a dangling reference either.
    "layout element ticketType FK is ON DELETE SET NULL",
    `"EventLayoutElement_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE SET NULL`,
  ],
  [
    // Powers the "is this ticket type on the map?" check the delete handler
    // runs before allowing a deletion.
    "index on EventLayoutElement.ticketTypeId",
    `CREATE INDEX "EventLayoutElement_ticketTypeId_idx"`,
  ],
];

// Each side must own its half cleanly. If a field ended up on BOTH tables the
// two could silently disagree — an event charging one rate while the platform
// reports another, or two different GSTINs on the same return.
const MUST_NOT_BE_ON_CAMPAIGN = ["gstEnabled", "gstin", "gstLegalName", "invoicePrefix", "invoiceSequence"];
const MUST_NOT_BE_ON_SITE_SETTINGS = [
  "defaultCgstRateBp", "defaultSgstRateBp", "defaultPriceIncludesGst", "defaultHsnSacCode",
  "placeOfSupplyCode", "placeOfSupplyName",
];

const campaignSchemaFields = schemaModelFields("Campaign");
for (const field of MUST_NOT_BE_ON_CAMPAIGN) {
  checks++;
  if (campaignSchemaFields.has(field)) failures.push(`Campaign.${field} belongs on SiteSettings but is still in schema.prisma`);
}

const settingsSchemaFields = schemaModelFields("SiteSettings");
const settingsDropped = droppedColumns("SiteSettings");
for (const field of MUST_NOT_BE_ON_SITE_SETTINGS) {
  checks++;
  if (settingsSchemaFields.has(field)) failures.push(`SiteSettings.${field} belongs on Campaign but is still in schema.prisma`);
  checks++;
  if (!settingsDropped.has(field)) failures.push(`SiteSettings.${field} is never dropped by the migration`);
}

for (const [label, needle] of REQUIRED_SQL) {
  checks++;
  if (!migrationText.includes(needle)) failures.push(`Migration is missing the ${label}`);
}

// Every new column must be nullable or defaulted — otherwise applying this to
// a database with existing rows fails outright.
const addColumnLines = migrationText.match(/ADD COLUMN "[^"]+"[^,;]*/g) ?? [];
for (const line of addColumnLines) {
  checks++;
  const notNullWithoutDefault = /NOT NULL/.test(line) && !/DEFAULT/.test(line);
  if (notNullWithoutDefault) {
    failures.push(`Unsafe on a live table (NOT NULL with no DEFAULT): ${line.trim()}`);
  }
}

// --------------------------------------------------------------------------

console.log(`\n${checks} schema/migration checks run.`);
if (failures.length) {
  console.error(`\n${failures.length} PROBLEM(S):\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log("Schema and migration agree.\n");
