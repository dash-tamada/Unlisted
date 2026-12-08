import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { requirePlatformAdminSession } from "@/lib/require-admin";

/**
 * Platform-wide "Custom Message" WhatsApp cost-tracking configuration — the
 * currently-approved template category (see lib/whatsapp-billing.ts's own
 * comment for why this is a manually-set fact, not something read off
 * Pinnacle/Meta automatically) and the default per-message rate used for any
 * organizer that hasn't set its own override (Organization.
 * whatsappUtilityRatePaise/whatsappMarketingRatePaise, edited from that
 * organizer's own Event Partner detail page). Same singleton SiteSettings
 * row GST identity, social links, and the refund gateway fee already live
 * on. Gated on requirePlatformAdminSession() — same level as those settings
 * routes — since this is a platform-wide default, not a per-event setting.
 */

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const settings = await prisma.siteSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton" },
      update: {},
      select: {
        customMessageCategory: true,
        defaultWhatsappUtilityRatePaise: true,
        defaultWhatsappMarketingRatePaise: true,
        defaultWhatsappBroadcastRatePaise: true,
      },
    });
    return NextResponse.json({ settings });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load WhatsApp messaging settings.");
  }
}

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));

    const category = body.customMessageCategory;
    if (category !== "UTILITY" && category !== "MARKETING") {
      return NextResponse.json({ error: "Category must be either Utility or Marketing." }, { status: 400 });
    }

    const utilityRupees = typeof body.defaultUtilityRateRupees === "number" ? body.defaultUtilityRateRupees : null;
    const marketingRupees = typeof body.defaultMarketingRateRupees === "number" ? body.defaultMarketingRateRupees : null;
    const broadcastRupees = typeof body.defaultBroadcastRateRupees === "number" ? body.defaultBroadcastRateRupees : null;
    if (utilityRupees === null || Number.isNaN(utilityRupees) || utilityRupees < 0) {
      return NextResponse.json({ error: "Enter a valid Utility message rate (₹, 0 or more)." }, { status: 400 });
    }
    if (marketingRupees === null || Number.isNaN(marketingRupees) || marketingRupees < 0) {
      return NextResponse.json({ error: "Enter a valid Marketing message rate (₹, 0 or more)." }, { status: 400 });
    }
    if (broadcastRupees === null || Number.isNaN(broadcastRupees) || broadcastRupees < 0) {
      return NextResponse.json({ error: "Enter a valid Campaign broadcast rate (₹, 0 or more)." }, { status: 400 });
    }

    const settings = await prisma.siteSettings.upsert({
      where: { id: "singleton" },
      create: {
        id: "singleton",
        customMessageCategory: category,
        defaultWhatsappUtilityRatePaise: Math.round(utilityRupees * 100),
        defaultWhatsappMarketingRatePaise: Math.round(marketingRupees * 100),
        defaultWhatsappBroadcastRatePaise: Math.round(broadcastRupees * 100),
      },
      update: {
        customMessageCategory: category,
        defaultWhatsappUtilityRatePaise: Math.round(utilityRupees * 100),
        defaultWhatsappMarketingRatePaise: Math.round(marketingRupees * 100),
        defaultWhatsappBroadcastRatePaise: Math.round(broadcastRupees * 100),
      },
      select: {
        customMessageCategory: true,
        defaultWhatsappUtilityRatePaise: true,
        defaultWhatsappMarketingRatePaise: true,
        defaultWhatsappBroadcastRatePaise: true,
      },
    });

    return NextResponse.json({ settings });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update WhatsApp messaging settings.");
  }
}
