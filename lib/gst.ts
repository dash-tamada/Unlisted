/**
 * GST arithmetic for native ticketing — the single place inclusive/exclusive
 * pricing, CGST/SGST splitting, and coupon-discount ordering are decided.
 *
 * This module is deliberately PURE: no prisma, no next/headers, no I/O of any
 * kind. That's what lets the storefront (a Client Component), the checkout
 * route, the coupon-preview endpoint and the GSTR-1 export all call the exact
 * same function and be structurally incapable of disagreeing about what a
 * ticket's tax was. Invoice numbering, which does need the database, lives
 * separately in lib/invoice.ts for the same reason.
 *
 * ---------------------------------------------------------------------------
 * Units
 * ---------------------------------------------------------------------------
 * Amounts are PAISE (integers). Rates are BASIS POINTS (integers, 1% = 100bp).
 *
 * Neither is arbitrary. GST on a ₹999 ticket at 9% CGST is ₹89.91 — a
 * whole-rupee column throws away 91 paise per ticket, and across a few
 * thousand tickets that discarded remainder is exactly the kind of drift that
 * makes a GSTR-1 return fail reconciliation against the gateway's settlement
 * report. Basis points exist because real GST slabs split into halves that
 * aren't integer percentages: 5% GST is CGST 2.5% + SGST 2.5%.
 *
 * Every intermediate here stays an integer. The one place a division happens
 * (mulDivRound) rounds explicitly and immediately, so there is never a float
 * sitting in a variable waiting to be added to another float.
 *
 * ---------------------------------------------------------------------------
 * The two pricing modes
 * ---------------------------------------------------------------------------
 * TicketType.priceIncludesGst decides how TicketPhase.price is read:
 *
 *   EXCLUSIVE (priceIncludesGst = false) — price is the taxable value, tax is
 *   added on top. ₹1,000 at 9%+9% → taxable ₹1,000, CGST ₹90, SGST ₹90,
 *   customer pays ₹1,180.
 *
 *   INCLUSIVE (priceIncludesGst = true) — price is the all-in amount, tax is
 *   backed out of it. ₹1,000 at 9%+9% → taxable ₹847.46, CGST ₹76.27,
 *   SGST ₹76.27, customer pays ₹1,000.
 *
 * ---------------------------------------------------------------------------
 * Where the coupon discount lands
 * ---------------------------------------------------------------------------
 * The discount is applied to the LISTED amount — the number the customer saw
 * on the ticket card — before GST is computed. This is both what customers
 * expect ("20% off ₹1,000" should visibly take ₹200 off) and what GST law
 * requires: a discount given at the time of supply and shown on the invoice
 * reduces the taxable value (Section 15(3)(a) CGST Act), so tax is charged on
 * ₹800, not ₹1,000.
 *
 * The consequence differs by mode, and both are correct:
 *   EXCLUSIVE: ₹1,000 − ₹200 = ₹800 taxable → +₹144 tax → pays ₹944
 *   INCLUSIVE: ₹1,000 − ₹200 = ₹800 payable → taxable ₹677.97 + ₹122.03 tax
 */

/** Basis points representing 100%. A rate of 900bp is 9%. */
export const BP_SCALE = 10_000;

/** Sanity ceiling on a single component rate. No Indian GST component
 *  exceeds 14% (28% slab split in half); 50% leaves generous headroom while
 *  still catching a fat-fingered "1800" meant as 18% but entered as 1800%. */
export const MAX_COMPONENT_RATE_BP = 5_000;

/** The GST slabs an event organiser realistically picks from, offered in the
 *  admin UI as one-click presets. Admission to events is 18% for most
 *  categories and 28% for casinos/racing/IPL-style events; 5% and 12% appear
 *  on bundled food/accommodation packages. Each splits evenly into CGST+SGST
 *  for an intra-state supply, which event admission always is — the place of
 *  supply is the venue. */
export const GST_SLAB_PRESETS = [
  { label: "0% (Exempt)", totalBp: 0 },
  { label: "5%", totalBp: 500 },
  { label: "12%", totalBp: 1_200 },
  { label: "18%", totalBp: 1_800 },
  { label: "28%", totalBp: 2_800 },
] as const;

/** SAC 998554 — "reservation services for event tickets". The default
 *  offered to admins so nobody has to go looking it up, freely overridable. */
export const DEFAULT_EVENT_SAC_CODE = "998554";

export type GstRateConfig = {
  gstEnabled: boolean;
  cgstRateBp: number;
  sgstRateBp: number;
  priceIncludesGst: boolean;
};

export type PricingInput = GstRateConfig & {
  /** Sum of listed ticket prices before any discount, in paise. "Listed"
   *  means whatever the customer sees on the ticket card — which is the
   *  tax-inclusive figure in inclusive mode and the pre-tax figure in
   *  exclusive mode. */
  grossListedPaise: number;
  /** Coupon discount to apply against the listed amount, in paise. Already
   *  validated and capped by lib/coupons.ts; clamped again here so this
   *  function is safe to call with unvalidated input (e.g. a UI preview). */
  discountPaise?: number;
};

export type PricingBreakdown = {
  grossListedPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  cgstRateBp: number;
  sgstRateBp: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  totalTaxPaise: number;
  /** Exactly what the customer is charged — the amount handed to Razorpay. */
  totalPaise: number;
  gstApplied: boolean;
  priceIncludedGst: boolean;
};

/** Integer-safe (value * numerator / denominator) with half-up rounding.
 *
 *  Inputs are bounded well inside IEEE-754's exact-integer range: a ₹10,00,000
 *  order is 10^8 paise, and the largest intermediate here is value * BP_SCALE
 *  = 10^12, versus Number.MAX_SAFE_INTEGER ≈ 9x10^15. The guard below exists
 *  anyway, because silently returning a wrong tax figure is far worse than
 *  throwing — this is money that ends up on a statutory return. */
function mulDivRound(value: number, numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  const product = value * numerator;
  if (!Number.isSafeInteger(product)) {
    throw new RangeError(`GST calculation overflow: ${value} * ${numerator} exceeds safe integer range.`);
  }
  return Math.round(product / denominator);
}

/** Splits a total tax amount into CGST and SGST components in proportion to
 *  their rates, guaranteeing the two parts sum to EXACTLY the input — the
 *  remainder from rounding the first component is absorbed by the second
 *  rather than being dropped.
 *
 *  This matters more than it looks: rounding each component independently
 *  lets `cgst + sgst` come out one paisa away from `total - taxable`, which
 *  breaks the invariant the GSTR-1 return is checked against. With the
 *  equal rates that intra-state supply always uses, this yields the
 *  conventional "half each, odd paisa to SGST" result. */
function splitTax(totalTaxPaise: number, cgstRateBp: number, sgstRateBp: number): { cgst: number; sgst: number } {
  const combined = cgstRateBp + sgstRateBp;
  if (combined === 0 || totalTaxPaise === 0) return { cgst: 0, sgst: 0 };
  const cgst = mulDivRound(totalTaxPaise, cgstRateBp, combined);
  return { cgst, sgst: totalTaxPaise - cgst };
}

export function normalizeRateBp(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_COMPONENT_RATE_BP);
}

/**
 * The one function that turns a listed price + a discount + a rate config
 * into the exact set of numbers written onto an Order.
 *
 * Guarantees, all asserted by assertBreakdownBalances() below and covered by
 * the unit tests in lib/__tests__/gst.test.ts:
 *   taxableValuePaise + cgstAmountPaise + sgstAmountPaise === totalPaise
 *   inclusive:  grossListedPaise − discountPaise === totalPaise
 *   exclusive:  grossListedPaise − discountPaise === taxableValuePaise
 */
export function computePricing(input: PricingInput): PricingBreakdown {
  const grossListedPaise = Math.max(0, Math.round(input.grossListedPaise));
  // Clamped, not trusted: a stale UI or a tampered request must never be
  // able to drive the payable amount negative.
  const discountPaise = Math.min(grossListedPaise, Math.max(0, Math.round(input.discountPaise ?? 0)));
  const netPaise = grossListedPaise - discountPaise;

  const cgstRateBp = normalizeRateBp(input.cgstRateBp);
  const sgstRateBp = normalizeRateBp(input.sgstRateBp);
  const combinedBp = cgstRateBp + sgstRateBp;
  // "GST enabled but both rates are zero" is a real, legitimate state — a
  // genuinely exempt event. Treating it as not-applied keeps a meaningless
  // 0% line off the invoice and out of the B2CS return.
  const gstApplied = Boolean(input.gstEnabled) && combinedBp > 0;

  if (!gstApplied) {
    return {
      grossListedPaise,
      discountPaise,
      taxableValuePaise: netPaise,
      cgstRateBp: 0,
      sgstRateBp: 0,
      cgstAmountPaise: 0,
      sgstAmountPaise: 0,
      totalTaxPaise: 0,
      totalPaise: netPaise,
      gstApplied: false,
      priceIncludedGst: Boolean(input.priceIncludesGst),
    };
  }

  let taxableValuePaise: number;
  let totalPaise: number;

  if (input.priceIncludesGst) {
    // Back the tax out: taxable = total * 10000 / (10000 + rate).
    totalPaise = netPaise;
    taxableValuePaise = mulDivRound(netPaise, BP_SCALE, BP_SCALE + combinedBp);
  } else {
    // Add the tax on top. Note the total is derived from the SPLIT
    // components rather than computed independently, so the invariant holds
    // by construction instead of by coincidence of rounding.
    taxableValuePaise = netPaise;
    totalPaise = taxableValuePaise + mulDivRound(taxableValuePaise, combinedBp, BP_SCALE);
  }

  const totalTaxPaise = totalPaise - taxableValuePaise;
  const { cgst, sgst } = splitTax(totalTaxPaise, cgstRateBp, sgstRateBp);

  const breakdown: PricingBreakdown = {
    grossListedPaise,
    discountPaise,
    taxableValuePaise,
    cgstRateBp,
    sgstRateBp,
    cgstAmountPaise: cgst,
    sgstAmountPaise: sgst,
    totalTaxPaise,
    totalPaise,
    gstApplied: true,
    priceIncludedGst: true === input.priceIncludesGst,
  };

  assertBreakdownBalances(breakdown);
  return breakdown;
}

/** Fails loudly if a breakdown's parts don't add up. Called on every
 *  computed breakdown and again immediately before an Order is written.
 *  A thrown error here surfaces as a failed checkout the customer can
 *  retry — strictly better than persisting a tax figure that will later be
 *  filed on a return and can't be quietly corrected. */
export function assertBreakdownBalances(b: PricingBreakdown): void {
  const summed = b.taxableValuePaise + b.cgstAmountPaise + b.sgstAmountPaise;
  if (summed !== b.totalPaise) {
    throw new Error(
      `GST breakdown does not balance: taxable ${b.taxableValuePaise} + CGST ${b.cgstAmountPaise} + SGST ${b.sgstAmountPaise} = ${summed}, expected total ${b.totalPaise}.`
    );
  }
  const net = b.grossListedPaise - b.discountPaise;
  const anchor = b.gstApplied && b.priceIncludedGst ? b.totalPaise : b.taxableValuePaise;
  if (anchor !== net) {
    throw new Error(
      `GST breakdown does not reconcile to the listed price: gross ${b.grossListedPaise} − discount ${b.discountPaise} = ${net}, but anchor is ${anchor}.`
    );
  }
}

/** The invoicing entity's identity, as stored on SiteSettings. Deliberately
 *  contains no rates: how much tax to charge is a property of the event. */
export type GstSettings = {
  gstEnabled: boolean;
  gstin: string | null;
  gstLegalName: string | null;
};

/** An event's own tax treatment, as stored on Campaign. */
export type CampaignGstConfig = {
  cgstRateBp: number;
  sgstRateBp: number;
  priceIncludesGst: boolean;
  hsnSacCode: string | null;
};

/**
 * Resolves the rate a ticket type actually sells at. Three levels, in order:
 *
 *   1. The platform master switch (SiteSettings.gstEnabled). Off means no tax
 *      anywhere, whatever any event has configured — a company either is
 *      registered for GST or it isn't, and that isn't an event's decision.
 *   2. The ticket type's own rate, if an admin set one deliberately.
 *   3. Otherwise the event's rate.
 *
 * Step 2 keys off `ticketType.gstEnabled`, which means "someone configured
 * this type explicitly" rather than "this type is taxed". That distinction is
 * what allows one ticket type to be pinned at 0% inside an 18% event without
 * the event rate silently overwriting it on the next read.
 *
 * An event whose own rate is 0/0 and has no overrides charges no GST. That is
 * the correct, deliberate way to run an exempt event — but it's also what a
 * brand-new event looks like before anyone sets a rate, which is why the
 * admin UI warns when GST is on globally and an event still has no rate.
 */
export function resolveTicketTypeGst(
  ticketType: { gstEnabled: boolean; cgstRateBp: number; sgstRateBp: number; priceIncludesGst: boolean; hsnSacCode: string | null },
  campaign: CampaignGstConfig,
  settings: Pick<GstSettings, "gstEnabled"> | null
): GstRateConfig & { hsnSacCode: string | null } {
  // A null settings row (nobody has opened Admin -> Settings yet) reads as
  // GST switched off — never as "apply some default rate", which would start
  // charging tax nobody configured.
  if (!settings || !settings.gstEnabled) {
    return { gstEnabled: false, cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: ticketType.priceIncludesGst, hsnSacCode: null };
  }
  if (ticketType.gstEnabled) {
    return {
      gstEnabled: true,
      cgstRateBp: normalizeRateBp(ticketType.cgstRateBp),
      sgstRateBp: normalizeRateBp(ticketType.sgstRateBp),
      priceIncludesGst: ticketType.priceIncludesGst,
      hsnSacCode: ticketType.hsnSacCode || campaign.hsnSacCode || DEFAULT_EVENT_SAC_CODE,
    };
  }
  return {
    gstEnabled: true,
    cgstRateBp: normalizeRateBp(campaign.cgstRateBp),
    sgstRateBp: normalizeRateBp(campaign.sgstRateBp),
    priceIncludesGst: campaign.priceIncludesGst,
    hsnSacCode: campaign.hsnSacCode || DEFAULT_EVENT_SAC_CODE,
  };
}

/** Place of supply for one event — the venue's state. Per-event by law, so
 *  there's no platform fallback to consult. Returned as a pair because the
 *  GSTR-1 B2CS sheet needs "36-Telangana", not just "36". */
export function resolvePlaceOfSupply(campaign: {
  placeOfSupplyCode: string | null;
  placeOfSupplyName: string | null;
}): { code: string | null; name: string | null } {
  if (!campaign.placeOfSupplyCode) return { code: null, name: null };
  return {
    code: campaign.placeOfSupplyCode,
    name: campaign.placeOfSupplyName || stateNameForCode(campaign.placeOfSupplyCode),
  };
}

/** True when the platform charges GST but this event hasn't been given a
 *  rate — the one configuration gap that silently sells untaxed tickets, so
 *  every admin surface that can show it, does. */
export function eventMissingGstRate(
  campaign: CampaignGstConfig,
  settings: Pick<GstSettings, "gstEnabled"> | null,
  ticketTypes: { gstEnabled: boolean; cgstRateBp: number; sgstRateBp: number }[] = []
): boolean {
  if (!settings?.gstEnabled) return false;
  if (campaign.cgstRateBp + campaign.sgstRateBp > 0) return false;
  // An event rate of 0 is still fine if every type overrides it with a real
  // rate — only flag when nothing anywhere would charge tax.
  return !ticketTypes.some((t) => t.gstEnabled && t.cgstRateBp + t.sgstRateBp > 0);
}

// ---------------------------------------------------------------------------
// Formatting / parsing helpers, shared by the admin UI, the storefront and
// the GSTR export so a rate is displayed identically everywhere.
// ---------------------------------------------------------------------------

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Rupee-string for display and for the GSTR workbook's text columns. Always
 *  two decimals — "1180.00", never "1180" — because a GST return's amount
 *  columns are read as decimals and a bare integer invites ambiguity. */
export function paiseToRupeeString(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.round(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Numeric rupees, for spreadsheet cells that should hold a real number the
 *  user can sum, rather than text. */
export function paiseToRupeeNumber(paise: number): number {
  return Math.round(paise) / 100;
}

export function bpToPercentString(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = bp % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

export function bpToPercentNumber(bp: number): number {
  return bp / 100;
}

/** Parses an admin-typed percentage ("18", "2.5", "9.00") into basis points.
 *  Returns null for anything unparseable or out of range so the caller can
 *  surface a field-level validation error rather than silently coercing a
 *  typo to 0%. */
export function parsePercentToBp(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  const bp = Math.round(n * 100);
  if (bp > MAX_COMPONENT_RATE_BP) return null;
  return bp;
}

/** Structural GSTIN check: 2-digit state code, 10-char PAN, entity digit,
 *  'Z', checksum char. Deliberately format-only — it catches transposition
 *  and truncation typos without pretending to verify the number actually
 *  exists, which only a GSTN lookup could do. */
export function isValidGstinFormat(gstin: string): boolean {
  return /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase());
}

/** The GSTIN's first two digits are the state code, and for an intra-state
 *  supply that is also the place of supply — so an admin who enters a GSTIN
 *  gets the place of supply filled in for free, and a mismatch between the
 *  two becomes visible instead of silently producing a return that a CA has
 *  to reconcile by hand. */
export function stateCodeFromGstin(gstin: string): string | null {
  const trimmed = gstin.trim().toUpperCase();
  if (!isValidGstinFormat(trimmed)) return null;
  return trimmed.slice(0, 2);
}

/** GST state codes, used for the place-of-supply picker and to render the
 *  "36-Telangana" form the GSTR-1 B2CS sheet expects. */
export const GST_STATE_CODES: { code: string; name: string }[] = [
  { code: "01", name: "Jammu and Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
];

export function stateNameForCode(code: string | null | undefined): string | null {
  if (!code) return null;
  return GST_STATE_CODES.find((s) => s.code === code)?.name ?? null;
}

/** "36-Telangana" — the exact form the GSTR-1 offline utility expects in the
 *  B2CS sheet's Place Of Supply column. */
export function placeOfSupplyLabel(code: string | null | undefined, name: string | null | undefined): string {
  if (!code) return "";
  return `${code}-${name || stateNameForCode(code) || ""}`.replace(/-$/, "");
}
