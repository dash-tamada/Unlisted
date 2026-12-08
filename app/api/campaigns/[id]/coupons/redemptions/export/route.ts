import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { paiseToRupeeNumber } from "@/lib/gst";
import { REDEMPTION_STATUS_LABELS, type RedemptionStatus } from "@/lib/coupon-math";
import { format as formatDate } from "date-fns";

/** Coupon redemption history as a downloadable sheet — the same data as the
 *  on-screen report, for reconciling a promotion's cost against its revenue
 *  outside the app. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ORDERS);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { code: true } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;
    const couponId = req.nextUrl.searchParams.get("couponId");

    const redemptions = await prisma.couponRedemption.findMany({
      where: { campaignId: params.id, ...(couponId ? { couponId } : {}) },
      orderBy: { reservedAt: "desc" },
      include: {
        order: {
          select: {
            status: true,
            quantity: true,
            grossListedPaise: true,
            totalPaise: true,
            invoiceNumber: true,
            paidAt: true,
            ticketPhase: { select: { name: true, ticketType: { select: { name: true } } } },
          },
        },
      },
    });

    const headers = [
      "Coupon Code",
      "Buyer Name",
      "Mobile",
      "Email",
      "Ticket Type",
      "Phase",
      "Tickets",
      "Order Value Before Discount (₹)",
      "Discount (₹)",
      "Amount Paid (₹)",
      "Redemption Status",
      "Order Status",
      "Invoice No.",
      "Applied At",
      "Redeemed At",
      "Released At",
      "Release Reason",
    ];

    const rows = redemptions.map((r) => [
      r.couponCode,
      r.buyerName,
      r.buyerMobile,
      r.buyerEmail || "",
      r.order?.ticketPhase.ticketType.name || "",
      r.order?.ticketPhase.name || "",
      r.order?.quantity ?? "",
      paiseToRupeeNumber(r.orderGrossPaise),
      paiseToRupeeNumber(r.discountPaise),
      paiseToRupeeNumber(r.orderTotalPaise),
      REDEMPTION_STATUS_LABELS[r.status as RedemptionStatus] || r.status,
      r.order?.status || "",
      r.order?.invoiceNumber || "",
      formatDate(r.reservedAt, "yyyy-MM-dd HH:mm:ss"),
      r.redeemedAt ? formatDate(r.redeemedAt, "yyyy-MM-dd HH:mm:ss") : "",
      r.releasedAt ? formatDate(r.releasedAt, "yyyy-MM-dd HH:mm:ss") : "",
      r.releaseReason || "",
    ]);

    const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Coupon Redemptions", format);

    return new NextResponse(toResponseBody(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${campaign.code}-coupon-redemptions.${extension}"`,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not export coupon redemptions.");
  }
}
