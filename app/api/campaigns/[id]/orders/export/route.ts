import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { bpToPercentNumber, paiseToRupeeNumber } from "@/lib/gst";
import { format as formatDate } from "date-fns";

/** Every native ticket Order for this event, one row each — the report an
 *  Event Partner/Admin needs to reconcile payments or answer "who bought
 *  tickets" (spec section 20). Gated behind VIEW_ORDERS same as any other
 *  order-visibility route. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

    const orders = await prisma.order.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
      include: {
        ticketPhase: { select: { name: true, ticketType: { select: { name: true } } } },
        groupTicketPackage: { select: { name: true } },
        trackingLink: { select: { name: true } },
        tickets: { select: { uniqueCode: true, status: true } },
      },
    });

    const STATUS_LABELS: Record<string, string> = {
      PENDING: "Pending",
      PAYMENT_INITIATED: "Payment Initiated",
      PAID: "Paid",
      FAILED: "Failed",
      EXPIRED: "Expired",
      REFUNDED: "Refunded",
    };

    // Amounts come from the paise columns via paiseToRupeeNumber, not the
    // rounded rupee mirrors — this sheet gets reconciled against the payment
    // gateway's settlement report, where a rounded figure would show up as a
    // mismatch on every taxed order.
    const headers = [
      "Buyer Name",
      "Mobile",
      "Email",
      "Ticket Type",
      "Phase",
      "Group Package",
      "Quantity",
      "Unit Price (₹)",
      "Gross Before Discount (₹)",
      "Coupon",
      "Discount (₹)",
      "Taxable Value (₹)",
      "GST Rate (%)",
      "CGST (₹)",
      "SGST (₹)",
      "Total Amount (₹)",
      "Invoice No.",
      "Status",
      "Tracking Link",
      "Razorpay Order ID",
      "Razorpay Payment ID",
      "Ticket Codes",
      "Created At",
      "Paid At",
    ];

    const rows = orders.map((o) => [
      o.buyerName,
      o.buyerMobile,
      o.buyerEmail || "",
      o.ticketPhase.ticketType.name,
      o.ticketPhase.name,
      o.groupTicketPackage?.name || "",
      o.quantity,
      o.unitPrice,
      paiseToRupeeNumber(o.grossListedPaise),
      o.couponCode || "",
      paiseToRupeeNumber(o.discountPaise),
      paiseToRupeeNumber(o.taxableValuePaise),
      o.gstApplied ? bpToPercentNumber(o.cgstRateBp + o.sgstRateBp) : 0,
      paiseToRupeeNumber(o.cgstAmountPaise),
      paiseToRupeeNumber(o.sgstAmountPaise),
      paiseToRupeeNumber(o.totalPaise),
      o.invoiceNumber || "",
      STATUS_LABELS[o.status] || o.status,
      o.trackingLink?.name || "",
      o.razorpayOrderId || "",
      o.razorpayPaymentId || "",
      o.tickets.map((t) => t.uniqueCode).join(", "),
      formatDate(o.createdAt, "yyyy-MM-dd HH:mm:ss"),
      o.paidAt ? formatDate(o.paidAt, "yyyy-MM-dd HH:mm:ss") : "",
    ]);

    const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Orders", format);

    return new NextResponse(toResponseBody(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${campaign.code}-orders.${extension}"`,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not export orders.");
  }
}
