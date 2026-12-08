import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { buildMultiSheetExportBuffer, ExportFormat, ExportSheet } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { bpToPercentNumber, paiseToRupeeNumber, placeOfSupplyLabel, resolvePlaceOfSupply } from "@/lib/gst";
import { getGstSettings } from "@/lib/gst-settings";
import { format as formatDate } from "date-fns";

/**
 * GSTR-1 workbook for one event.
 *
 * ---------------------------------------------------------------------------
 * What this is, and what it isn't
 * ---------------------------------------------------------------------------
 * This produces the figures a filer needs, laid out in the shape the GST
 * portal's offline utility uses. It is NOT a direct upload to the portal and
 * does not claim to be: the real return is filed at the GSTIN level and
 * consolidates every supply that entity made in the period, whereas this
 * workbook covers one event. An organiser running three events in a month
 * has three of these to hand their accountant, who consolidates them. Saying
 * so plainly in the Notes sheet is better than implying a one-click filing
 * that would quietly under-report.
 *
 * ---------------------------------------------------------------------------
 * Why B2CS and not B2CL/B2B
 * ---------------------------------------------------------------------------
 * Ticket buyers are unregistered consumers and this platform never collects a
 * buyer GSTIN, so every supply here is B2C. Event admission is an intra-state
 * supply (the place of supply is the venue), which makes it B2C Small — the
 * ₹2.5 lakh B2CL threshold only applies to inter-state supplies, so no ticket
 * sale can land there. B2CS is reported as a RATE-WISE SUMMARY, not one row
 * per invoice, which is why the B2CS sheet aggregates and the invoice-level
 * detail lives on its own sheet for reconciliation.
 *
 * ---------------------------------------------------------------------------
 * Which orders count
 * ---------------------------------------------------------------------------
 * PAID orders only, by paidAt (the date of supply for a prepaid ticket),
 * within the requested period. Refunded orders are excluded from the return
 * figures and listed separately on the Refunds sheet, because a refund is
 * handled by a credit note in the period it occurs — netting it silently
 * against the original sale would misstate both periods.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

    // Period defaults to "everything", because an event's sales window rarely
    // aligns to a calendar month and an organiser exporting for the first time
    // wants the whole picture. A filer working month-by-month passes explicit
    // from/to dates.
    const fromParam = req.nextUrl.searchParams.get("from");
    const toParam = req.nextUrl.searchParams.get("to");
    const from = fromParam ? new Date(fromParam) : null;
    const to = toParam ? new Date(toParam) : null;
    if (from && Number.isNaN(from.getTime())) return NextResponse.json({ error: "Invalid 'from' date." }, { status: 400 });
    if (to && Number.isNaN(to.getTime())) return NextResponse.json({ error: "Invalid 'to' date." }, { status: 400 });
    // An end date given as a bare day means "through the end of that day" —
    // otherwise a sale at 3pm on the last day of the month silently drops out
    // of the return.
    if (to) to.setHours(23, 59, 59, 999);

    // Both queries share the same date window; only the status differs. Kept
    // as a separate object rather than spreading-and-overriding a status key,
    // so it's obvious at a glance that the refunds query isn't accidentally
    // inheriting status: "PAID".
    const periodFilter = {
      campaignId: params.id,
      ...(from || to ? { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };

    const orders = await prisma.order.findMany({
      where: { ...periodFilter, status: "PAID" },
      orderBy: { paidAt: "asc" },
      include: { ticketPhase: { select: { name: true, ticketType: { select: { name: true } } } } },
    });

    const refunded = await prisma.order.findMany({
      where: { ...periodFilter, status: "REFUNDED" },
      orderBy: { paidAt: "asc" },
    });

    // Seller identity is platform-wide; only the place of supply can be
    // overridden by this event.
    const gstSettings = await getGstSettings();
    const eventPos = resolvePlaceOfSupply(campaign);
    const placeOfSupply = placeOfSupplyLabel(eventPos.code, eventPos.name);
    const periodLabel = `${from ? formatDate(from, "dd MMM yyyy") : "Beginning"} to ${to ? formatDate(to, "dd MMM yyyy") : formatDate(new Date(), "dd MMM yyyy")}`;

    // ---------------------------------------------------------------- B2CS
    // Aggregated by (place of supply, combined rate). Note the aggregation
    // sums the STORED per-order tax amounts rather than recomputing tax on
    // the summed taxable value — recomputing would produce a figure that
    // differs by a rupee or two from the sum of the invoices actually issued,
    // and the invoices are what the customer holds.
    type RateBucket = { taxable: number; cgst: number; sgst: number; orders: number };
    const b2csBuckets = new Map<string, RateBucket & { rateBp: number; pos: string }>();

    for (const o of orders) {
      if (!o.gstApplied) continue;
      const pos = placeOfSupplyLabel(o.placeOfSupplyCode ?? eventPos.code, o.placeOfSupplyName ?? eventPos.name);
      const rateBp = o.cgstRateBp + o.sgstRateBp;
      const key = `${pos}|${rateBp}`;
      const bucket = b2csBuckets.get(key) ?? { taxable: 0, cgst: 0, sgst: 0, orders: 0, rateBp, pos };
      bucket.taxable += o.taxableValuePaise;
      bucket.cgst += o.cgstAmountPaise;
      bucket.sgst += o.sgstAmountPaise;
      bucket.orders += 1;
      b2csBuckets.set(key, bucket);
    }

    const b2csSheet: ExportSheet = {
      name: "b2cs",
      columnWidths: [10, 22, 10, 24, 18, 14, 14, 14, 20],
      rows: [
        // Header row matches the GSTR-1 offline utility's b2cs sheet so the
        // columns line up when a filer copies them across.
        ["Type", "Place Of Supply", "Rate", "Applicable % of Tax Rate", "Taxable Value", "Cess Amount", "Central Tax", "State/UT Tax", "E-Commerce GSTIN"],
        ...Array.from(b2csBuckets.values()).map((b) => [
          "OE", // Other than E-commerce — tickets are sold on the organiser's own storefront
          b.pos,
          bpToPercentNumber(b.rateBp),
          "",
          paiseToRupeeNumber(b.taxable),
          0,
          paiseToRupeeNumber(b.cgst),
          paiseToRupeeNumber(b.sgst),
          "",
        ]),
      ],
    };

    // ----------------------------------------------------------------- HSN
    // Aggregated by (SAC code, rate). UQC "OTH" and quantity = ticket count:
    // admission to an event is a service, and the ticket is the natural unit.
    type HsnBucket = { qty: number; total: number; taxable: number; cgst: number; sgst: number; rateBp: number; code: string };
    const hsnBuckets = new Map<string, HsnBucket>();

    for (const o of orders) {
      if (!o.gstApplied) continue;
      const code = o.hsnSacCode || campaign.hsnSacCode || "998554";
      const rateBp = o.cgstRateBp + o.sgstRateBp;
      const key = `${code}|${rateBp}`;
      const bucket = hsnBuckets.get(key) ?? { qty: 0, total: 0, taxable: 0, cgst: 0, sgst: 0, rateBp, code };
      bucket.qty += o.quantity;
      bucket.total += o.totalPaise;
      bucket.taxable += o.taxableValuePaise;
      bucket.cgst += o.cgstAmountPaise;
      bucket.sgst += o.sgstAmountPaise;
      hsnBuckets.set(key, bucket);
    }

    const hsnSheet: ExportSheet = {
      name: "hsn",
      columnWidths: [12, 40, 8, 14, 16, 10, 16, 16, 14, 14, 12],
      rows: [
        ["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount"],
        ...Array.from(hsnBuckets.values()).map((h) => [
          h.code,
          "Event admission — ticket booking services",
          "OTH-OTHERS",
          h.qty,
          paiseToRupeeNumber(h.total),
          bpToPercentNumber(h.rateBp),
          paiseToRupeeNumber(h.taxable),
          0, // Always zero: event admission is intra-state, so IGST never arises
          paiseToRupeeNumber(h.cgst),
          paiseToRupeeNumber(h.sgst),
          0,
        ]),
      ],
    };

    // ------------------------------------------------------- Invoice detail
    // Not part of the return itself — this is the register a filer or auditor
    // reconciles the summary sheets against, and the only place an individual
    // customer's invoice can be looked up.
    const detailSheet: ExportSheet = {
      name: "Invoice Register",
      columnWidths: [18, 12, 22, 14, 18, 16, 8, 14, 12, 14, 12, 12, 14, 14, 12],
      rows: [
        [
          "Invoice No.",
          "Invoice Date",
          "Buyer Name",
          "Buyer Mobile",
          "Ticket Type",
          "Phase",
          "Qty",
          "Gross Listed (₹)",
          "Discount (₹)",
          "Coupon",
          "Taxable Value (₹)",
          "Rate (%)",
          "CGST (₹)",
          "SGST (₹)",
          "Total (₹)",
        ],
        ...orders.map((o) => [
          o.invoiceNumber || "",
          o.invoicedAt ? formatDate(o.invoicedAt, "dd-MM-yyyy") : o.paidAt ? formatDate(o.paidAt, "dd-MM-yyyy") : "",
          o.buyerName,
          o.buyerMobile,
          o.ticketPhase.ticketType.name,
          o.ticketPhase.name,
          o.quantity,
          paiseToRupeeNumber(o.grossListedPaise),
          paiseToRupeeNumber(o.discountPaise),
          o.couponCode || "",
          paiseToRupeeNumber(o.taxableValuePaise),
          bpToPercentNumber(o.cgstRateBp + o.sgstRateBp),
          paiseToRupeeNumber(o.cgstAmountPaise),
          paiseToRupeeNumber(o.sgstAmountPaise),
          paiseToRupeeNumber(o.totalPaise),
        ]),
      ],
    };

    // ------------------------------------------------------------- Refunds
    const refundSheet: ExportSheet = {
      name: "Refunds",
      columnWidths: [18, 12, 22, 16, 14, 14, 14],
      rows: [
        ["Original Invoice No.", "Original Date", "Buyer Name", "Taxable Value (₹)", "CGST (₹)", "SGST (₹)", "Total Refunded (₹)"],
        ...refunded.map((o) => [
          o.invoiceNumber || "",
          o.paidAt ? formatDate(o.paidAt, "dd-MM-yyyy") : "",
          o.buyerName,
          paiseToRupeeNumber(o.taxableValuePaise),
          paiseToRupeeNumber(o.cgstAmountPaise),
          paiseToRupeeNumber(o.sgstAmountPaise),
          paiseToRupeeNumber(o.totalPaise),
        ]),
      ],
    };

    // ------------------------------------------------------------- Summary
    const totalTaxable = orders.reduce((s, o) => s + o.taxableValuePaise, 0);
    const totalCgst = orders.reduce((s, o) => s + o.cgstAmountPaise, 0);
    const totalSgst = orders.reduce((s, o) => s + o.sgstAmountPaise, 0);
    const totalCollected = orders.reduce((s, o) => s + o.totalPaise, 0);
    const totalDiscount = orders.reduce((s, o) => s + o.discountPaise, 0);
    const untaxedOrders = orders.filter((o) => !o.gstApplied).length;
    const missingInvoiceNumbers = orders.filter((o) => o.gstApplied && !o.invoiceNumber).length;

    const summarySheet: ExportSheet = {
      name: "Summary",
      columnWidths: [38, 30],
      rows: [
        ["GSTR-1 working — event ticket sales", ""],
        ["", ""],
        ["Event", campaign.name],
        ["Event code", campaign.code],
        ["GSTIN", gstSettings?.gstin || "NOT SET"],
        ["Legal name", gstSettings?.gstLegalName || "NOT SET"],
        ["Place of supply", placeOfSupply || "NOT SET"],
        ["Period", periodLabel],
        ["Generated", formatDate(new Date(), "dd MMM yyyy HH:mm")],
        ["", ""],
        ["Paid orders in period", orders.length],
        ["Tickets sold", orders.reduce((s, o) => s + o.quantity, 0)],
        ["Gross before discount (₹)", paiseToRupeeNumber(orders.reduce((s, o) => s + o.grossListedPaise, 0))],
        ["Discounts given (₹)", paiseToRupeeNumber(totalDiscount)],
        ["Total taxable value (₹)", paiseToRupeeNumber(totalTaxable)],
        ["Total CGST (₹)", paiseToRupeeNumber(totalCgst)],
        ["Total SGST (₹)", paiseToRupeeNumber(totalSgst)],
        ["Total collected from customers (₹)", paiseToRupeeNumber(totalCollected)],
        ["", ""],
        ["Refunded orders in period", refunded.length],
        ["Refunded value (₹)", paiseToRupeeNumber(refunded.reduce((s, o) => s + o.totalPaise, 0))],
        ["", ""],
        ["CHECKS", ""],
        // These two lines are the point of the Summary sheet. A silent gap
        // between what was collected and what's being reported is precisely
        // what an organiser needs told before they file, not after.
        ["Taxable + CGST + SGST equals collected", totalTaxable + totalCgst + totalSgst === totalCollected ? "OK" : "MISMATCH — do not file, contact support"],
        ["Paid orders with no GST applied", untaxedOrders === 0 ? "None" : `${untaxedOrders} — sold before GST was configured`],
        ["Paid orders missing an invoice number", missingInvoiceNumbers === 0 ? "None" : `${missingInvoiceNumbers} — see Invoice Register`],
        ["", ""],
        ["NOTES", ""],
        ["", "This workbook covers ONE event. GSTR-1 is filed per GSTIN and must"],
        ["", "consolidate every supply that entity made in the period — including"],
        ["", "other events and any non-ticket income. Hand this to your accountant"],
        ["", "as a working, not as a completed return."],
        ["", ""],
        ["", "Ticket buyers are unregistered consumers and event admission is an"],
        ["", "intra-state supply, so all sales are reported as B2CS (rate-wise"],
        ["", "summary). No B2B, B2CL or IGST rows arise from ticket sales."],
        ["", ""],
        ["", "Refunds are listed separately, not netted off. A refund is dealt with"],
        ["", "by a credit note in the period it happens; netting it against the"],
        ["", "original sale would misstate both periods."],
      ],
    };

    const { buffer, contentType, extension } = buildMultiSheetExportBuffer(
      [summarySheet, b2csSheet, hsnSheet, detailSheet, refundSheet],
      format
    );

    const filename = `${campaign.code}-gstr1-${from ? formatDate(from, "yyyyMMdd") : "all"}-${to ? formatDate(to, "yyyyMMdd") : "all"}.${extension}`;

    return new NextResponse(toResponseBody(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not generate the GSTR report.");
  }
}
