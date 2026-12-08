import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/**
 * Platform-wide cancellation/refund configuration — currently just the
 * gateway-fee deduction (see lib/refunds.ts#cancelOrder and the
 * SiteSettings.refundGatewayFeeBp schema comment for why this has to be a
 * number an admin sets, not something read off Razorpay automatically).
 * Same singleton SiteSettings row GST identity and social links already
 * live on. Gated on requirePlatformAdminSession() — same level as the GST settings
 * route this mirrors — since this is a platform-wide default, not a
 * per-event setting.
 */

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const settings = await prisma.siteSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton" },
      update: {},
      select: { refundGatewayFeeBp: true },
    });
    return NextResponse.json({ settings });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load refund settings.");
  }
}

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));
    const feePercent = typeof body.refundGatewayFeePercent === "number" ? body.refundGatewayFeePercent : null;
    if (feePercent === null || Number.isNaN(feePercent) || feePercent < 0 || feePercent > 100) {
      return NextResponse.json({ error: "Enter a gateway fee percentage between 0 and 100." }, { status: 400 });
    }
    // Basis points, matching the existing cgstRateBp/sgstRateBp convention
    // — e.g. 2.36% in the UI becomes 236 here.
    const refundGatewayFeeBp = Math.round(feePercent * 100);

    const settings = await prisma.siteSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", refundGatewayFeeBp },
      update: { refundGatewayFeeBp },
      select: { refundGatewayFeeBp: true },
    });

    return NextResponse.json({ settings });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update refund settings.");
  }
}
