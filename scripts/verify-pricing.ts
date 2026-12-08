/**
 * Pricing verification — run with `npm run verify:pricing`.
 *
 * This repo has no test runner, so rather than introduce one for a single
 * module, the GST and coupon arithmetic (the parts where a bug becomes a
 * wrong figure on a statutory return rather than a visible crash) is checked
 * by this standalone script. It imports only the PURE functions from
 * lib/gst.ts and lib/coupons.ts, so it needs no database and no environment.
 *
 * The property tests at the bottom matter more than the worked examples: they
 * sweep thousands of price/rate combinations asserting that the breakdown
 * always balances to the paisa, which is the one invariant a GSTR-1 return
 * is actually reconciled against.
 */

import {
  computePricing,
  assertBreakdownBalances,
  parsePercentToBp,
  paiseToRupeeString,
  isValidGstinFormat,
  stateCodeFromGstin,
  bpToPercentString,
  resolveTicketTypeGst,
  resolvePlaceOfSupply,
  eventMissingGstRate,
} from "../lib/gst";
import { formatInvoiceNumber } from "../lib/invoice-format";
// Imported from lib/coupon-math (the pure half) rather than lib/coupons,
// which pulls in a live Prisma client at module load and would make this
// script need a database it has no reason to touch.
import { computeDiscountPaise, normalizeMobileKey, normalizeCouponCode, describeCouponValue } from "../lib/coupon-math";

let passed = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failures.push(`${name}\n    expected: ${e}\n    actual:   ${a}`);
  }
}

function checkThrows(name: string, fn: () => unknown) {
  try {
    fn();
    failures.push(`${name}\n    expected a throw, got none`);
  } catch {
    passed++;
  }
}

const rupees = (n: number) => Math.round(n * 100);

// ---------------------------------------------------------------------------
// Exclusive pricing — tax added on top of the listed price
// ---------------------------------------------------------------------------
{
  const b = computePricing({
    grossListedPaise: rupees(1000),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: false,
  });
  check("exclusive 18% — taxable value", b.taxableValuePaise, rupees(1000));
  check("exclusive 18% — CGST", b.cgstAmountPaise, rupees(90));
  check("exclusive 18% — SGST", b.sgstAmountPaise, rupees(90));
  check("exclusive 18% — total payable", b.totalPaise, rupees(1180));
}

// ---------------------------------------------------------------------------
// Inclusive pricing — tax backed out of the listed price.
// ₹1000 / 1.18 = ₹847.4576... -> 84746 paise; tax 15254; split 7627/7627.
// ---------------------------------------------------------------------------
{
  const b = computePricing({
    grossListedPaise: rupees(1000),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: true,
  });
  check("inclusive 18% — taxable value", b.taxableValuePaise, 84746);
  check("inclusive 18% — CGST", b.cgstAmountPaise, 7627);
  check("inclusive 18% — SGST", b.sgstAmountPaise, 7627);
  check("inclusive 18% — customer still pays the listed price", b.totalPaise, rupees(1000));
}

// ---------------------------------------------------------------------------
// The odd-paisa case: an odd total tax must not vanish in the CGST/SGST split.
// ₹999 inclusive at 5% -> taxable 95143, tax 4757 (odd) -> 2378 + 2379.
// ---------------------------------------------------------------------------
{
  const b = computePricing({
    grossListedPaise: rupees(999),
    gstEnabled: true,
    cgstRateBp: 250,
    sgstRateBp: 250,
    priceIncludesGst: true,
  });
  check("odd-paisa split — components sum to total tax", b.cgstAmountPaise + b.sgstAmountPaise, b.totalTaxPaise);
  check("odd-paisa split — nothing lost", b.taxableValuePaise + b.cgstAmountPaise + b.sgstAmountPaise, rupees(999));
  check("odd-paisa split — differ by at most one paisa", Math.abs(b.cgstAmountPaise - b.sgstAmountPaise) <= 1, true);
}

// ---------------------------------------------------------------------------
// Discount ordering: the discount comes off the LISTED price, then GST is
// computed on what remains.
// ---------------------------------------------------------------------------
{
  const exclusive = computePricing({
    grossListedPaise: rupees(1000),
    discountPaise: rupees(200),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: false,
  });
  check("discount, exclusive — taxable value is post-discount", exclusive.taxableValuePaise, rupees(800));
  check("discount, exclusive — tax charged on ₹800 not ₹1000", exclusive.totalPaise, rupees(944));

  const inclusive = computePricing({
    grossListedPaise: rupees(1000),
    discountPaise: rupees(200),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: true,
  });
  check("discount, inclusive — customer pays listed minus discount", inclusive.totalPaise, rupees(800));
  check("discount, inclusive — taxable backed out of ₹800", inclusive.taxableValuePaise, 67797);
}

// ---------------------------------------------------------------------------
// Clamping — a stale UI or tampered request must never produce a negative
// payable amount or a discount larger than the order.
// ---------------------------------------------------------------------------
{
  const b = computePricing({
    grossListedPaise: rupees(500),
    discountPaise: rupees(900),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: true,
  });
  check("over-large discount is clamped to the order value", b.discountPaise, rupees(500));
  check("over-large discount cannot produce a negative total", b.totalPaise, 0);

  const neg = computePricing({
    grossListedPaise: rupees(500),
    discountPaise: -rupees(100),
    gstEnabled: true,
    cgstRateBp: 900,
    sgstRateBp: 900,
    priceIncludesGst: false,
  });
  check("negative discount is treated as zero", neg.discountPaise, 0);
}

// ---------------------------------------------------------------------------
// GST off, and GST on at 0% (a genuinely exempt event) — both must produce a
// clean untaxed order rather than a meaningless 0% tax line.
// ---------------------------------------------------------------------------
{
  const off = computePricing({ grossListedPaise: rupees(750), gstEnabled: false, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true });
  check("GST disabled — no tax applied", [off.gstApplied, off.totalPaise, off.taxableValuePaise], [false, rupees(750), rupees(750)]);

  const exempt = computePricing({ grossListedPaise: rupees(750), gstEnabled: true, cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: true });
  check("GST enabled at 0% — treated as not applied", exempt.gstApplied, false);
}

// ---------------------------------------------------------------------------
// Rate resolution, three levels: platform master switch -> ticket type
// override -> the event's own rate.
// ---------------------------------------------------------------------------
{
  const on = { gstEnabled: true };
  const event = { cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true, hsnSacCode: "998554" };
  const followsEvent = { gstEnabled: false, cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: true, hsnSacCode: null };

  check(
    "ticket type with no override follows the event rate",
    [resolveTicketTypeGst(followsEvent, event, on).cgstRateBp, resolveTicketTypeGst(followsEvent, event, on).sgstRateBp],
    [900, 900]
  );

  const overridden = resolveTicketTypeGst(
    { gstEnabled: true, cgstRateBp: 250, sgstRateBp: 250, priceIncludesGst: false, hsnSacCode: "996334" },
    event,
    on
  );
  check("ticket type override beats the event rate", [overridden.cgstRateBp, overridden.priceIncludesGst, overridden.hsnSacCode], [250, false, "996334"]);

  // A type pinned at 0% inside an 18% event must stay at 0% — which is why
  // "deliberately configured" is tracked separately from "has a non-zero rate".
  const zeroRated = resolveTicketTypeGst(
    { gstEnabled: true, cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: true, hsnSacCode: null },
    event,
    on
  );
  check("ticket type pinned at 0% is not overwritten by the event rate", [zeroRated.cgstRateBp, zeroRated.sgstRateBp], [0, 0]);

  check(
    "platform master switch off beats both the event and the type",
    resolveTicketTypeGst({ gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true, hsnSacCode: null }, event, { gstEnabled: false }).gstEnabled,
    false
  );

  // Nobody has opened Admin -> Settings yet. Must read as "no tax", never as
  // "apply some default" — charging tax nobody configured is far worse than
  // charging none.
  check(
    "missing settings row is treated as GST off",
    resolveTicketTypeGst({ gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true, hsnSacCode: null }, event, null).gstEnabled,
    false
  );

  // A new event before anyone sets a rate: the SAC still resolves to the
  // standard event-admission code rather than null.
  const unratedEvent = { cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: true, hsnSacCode: null };
  check("unrated event falls back to the standard SAC code", resolveTicketTypeGst(followsEvent, unratedEvent, on).hsnSacCode, "998554");
}

// ---------------------------------------------------------------------------
// The "silently selling untaxed" detector — GST on for the company, but this
// event never given a rate.
// ---------------------------------------------------------------------------
{
  const on = { gstEnabled: true };
  const unrated = { cgstRateBp: 0, sgstRateBp: 0, priceIncludesGst: true, hsnSacCode: null };
  const rated = { cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true, hsnSacCode: null };

  check("flags an event with no rate at all", eventMissingGstRate(unrated, on, []), true);
  check("does not flag an event that has a rate", eventMissingGstRate(rated, on, []), false);
  check(
    "does not flag a 0% event whose ticket types all override with a real rate",
    eventMissingGstRate(unrated, on, [{ gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900 }]),
    false
  );
  check(
    "still flags when the only override is itself 0%",
    eventMissingGstRate(unrated, on, [{ gstEnabled: true, cgstRateBp: 0, sgstRateBp: 0 }]),
    true
  );
  check("never flags when GST is switched off for the company", eventMissingGstRate(unrated, { gstEnabled: false }, []), false);
  check("never flags when settings have not been created", eventMissingGstRate(unrated, null, []), false);
}

// ---------------------------------------------------------------------------
// Place of supply — per event, the venue's state. No platform fallback.
// ---------------------------------------------------------------------------
{
  check(
    "event place of supply is used as set",
    resolvePlaceOfSupply({ placeOfSupplyCode: "29", placeOfSupplyName: "Karnataka" }),
    { code: "29", name: "Karnataka" }
  );
  check(
    "a missing name is resolved from the code",
    resolvePlaceOfSupply({ placeOfSupplyCode: "27", placeOfSupplyName: null }),
    { code: "27", name: "Maharashtra" }
  );
  check("an event with no place of supply reads as unset", resolvePlaceOfSupply({ placeOfSupplyCode: null, placeOfSupplyName: null }), {
    code: null,
    name: null,
  });
}

// ---------------------------------------------------------------------------
// Invoice numbering format — shared by the real issuer and the settings
// preview, so the number an admin is shown is the number that gets issued.
// ---------------------------------------------------------------------------
{
  check("invoice number formatting", [
    formatInvoiceNumber("INV/2026", 1),
    formatInvoiceNumber("INV/2026/", 42),
    formatInvoiceNumber(null, 7),
    formatInvoiceNumber("", 12345),
  ], ["INV/2026/0001", "INV/2026/0042", "INV/0007", "INV/12345"]);
}

// ---------------------------------------------------------------------------
// Coupon discount maths
// ---------------------------------------------------------------------------
{
  check(
    "percentage coupon",
    computeDiscountPaise({ discountType: "PERCENTAGE", percentBp: 2000, flatPaise: null, maxDiscountPaise: null }, rupees(1000)),
    rupees(200)
  );
  check(
    "percentage coupon respects its cap",
    computeDiscountPaise({ discountType: "PERCENTAGE", percentBp: 2000, flatPaise: null, maxDiscountPaise: rupees(150) }, rupees(1000)),
    rupees(150)
  );
  check(
    "flat coupon",
    computeDiscountPaise({ discountType: "FLAT", percentBp: null, flatPaise: rupees(250), maxDiscountPaise: null }, rupees(1000)),
    rupees(250)
  );
  check(
    "flat coupon larger than the order is capped at the order",
    computeDiscountPaise({ discountType: "FLAT", percentBp: null, flatPaise: rupees(500), maxDiscountPaise: null }, rupees(300)),
    rupees(300)
  );
  check(
    "percentage rounds to the nearest paisa",
    computeDiscountPaise({ discountType: "PERCENTAGE", percentBp: 3333, flatPaise: null, maxDiscountPaise: null }, rupees(999)),
    33297
  );
}

// ---------------------------------------------------------------------------
// Normalization — the per-customer limit is only as good as its key
// ---------------------------------------------------------------------------
{
  check("mobile normalization strips country code and formatting", [
    normalizeMobileKey("+91 98765 43210"),
    normalizeMobileKey("09876543210"),
    normalizeMobileKey("9876543210"),
  ], ["9876543210", "9876543210", "9876543210"]);

  check("coupon code normalization", [normalizeCouponCode(" summer 20 "), normalizeCouponCode("SUMMER20")], ["SUMMER20", "SUMMER20"]);

  check(
    "coupon value descriptions",
    [
      describeCouponValue({ discountType: "PERCENTAGE", percentBp: 2000, flatPaise: null, maxDiscountPaise: null }),
      describeCouponValue({ discountType: "PERCENTAGE", percentBp: 2000, flatPaise: null, maxDiscountPaise: 50000 }),
      describeCouponValue({ discountType: "FLAT", percentBp: null, flatPaise: 25000, maxDiscountPaise: null }),
    ],
    ["20% off", "20% off (up to ₹500)", "₹250 off"]
  );
}

// ---------------------------------------------------------------------------
// Parsing and formatting helpers
// ---------------------------------------------------------------------------
{
  check("percent parsing", [parsePercentToBp("18"), parsePercentToBp("2.5"), parsePercentToBp("9.00")], [1800, 250, 900]);
  check("percent parsing rejects nonsense", [parsePercentToBp("abc"), parsePercentToBp("-1"), parsePercentToBp("900")], [null, null, null]);
  check("bp formatting", [bpToPercentString(1800), bpToPercentString(250), bpToPercentString(0)], ["18", "2.5", "0"]);
  check("rupee formatting always has two decimals", [paiseToRupeeString(118000), paiseToRupeeString(7627), paiseToRupeeString(5)], ["1180.00", "76.27", "0.05"]);
  check("GSTIN format validation", [isValidGstinFormat("36AABCT1332L1ZN"), isValidGstinFormat("36AABCT1332L1Z"), isValidGstinFormat("hello")], [true, false, false]);
  check("state code derived from GSTIN", stateCodeFromGstin("36AABCT1332L1ZN"), "36");
}

// ---------------------------------------------------------------------------
// Property sweep — the invariant that actually matters.
//
// Across every realistic combination of price, slab and pricing mode, the
// breakdown must balance exactly: taxable + CGST + SGST === total, and the
// listed price must reconcile. assertBreakdownBalances throws if either
// fails, so a silent one-paisa drift can't slip through.
// ---------------------------------------------------------------------------
{
  const slabs = [0, 500, 1200, 1800, 2800];
  let combinations = 0;
  let mismatched = 0;

  for (const totalBp of slabs) {
    const half = totalBp / 2;
    for (let priceRupees = 1; priceRupees <= 5000; priceRupees += 7) {
      for (const inclusive of [true, false]) {
        for (const discountRupees of [0, 1, 99, Math.floor(priceRupees / 3)]) {
          const b = computePricing({
            grossListedPaise: rupees(priceRupees),
            discountPaise: rupees(discountRupees),
            gstEnabled: true,
            cgstRateBp: half,
            sgstRateBp: half,
            priceIncludesGst: inclusive,
          });
          combinations++;
          try {
            assertBreakdownBalances(b);
          } catch {
            mismatched++;
          }
          if (b.totalPaise < 0 || b.taxableValuePaise < 0) mismatched++;
        }
      }
    }
  }

  check(`property sweep — all ${combinations} combinations balance`, mismatched, 0);
}

// Quantity scaling: buying N tickets must cost exactly N times one ticket's
// tax-inclusive price, with no per-ticket rounding creeping in — which is why
// the breakdown is computed once on the order total, never per ticket and
// summed.
{
  const one = computePricing({ grossListedPaise: rupees(999), gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true });
  const ten = computePricing({ grossListedPaise: rupees(9990), gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true });
  check("order total is exactly 10x the single-ticket price", ten.totalPaise, one.totalPaise * 10);
}

// Overflow guard: an absurd amount must throw rather than silently return a
// wrong tax figure.
checkThrows("implausibly large amount throws instead of silently misreporting", () =>
  computePricing({ grossListedPaise: Number.MAX_SAFE_INTEGER, gstEnabled: true, cgstRateBp: 900, sgstRateBp: 900, priceIncludesGst: true })
);

// ---------------------------------------------------------------------------

console.log(`\n${passed} checks passed.`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n`);
  for (const f of failures) console.error(`  ✗ ${f}\n`);
  process.exit(1);
}
console.log("All pricing checks passed.\n");
