import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { campaignBlockedReason } from "@/lib/campaign-availability";

export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    include: { organization: { select: { status: true } } },
  });

  if (!campaign || campaign.status !== "LIVE") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }
  // Independent re-check (spec section 14) — even if status somehow reads
  // LIVE, an org-owned event whose approval was revoked, whose sales were
  // explicitly paused, or whose partner account is fully disabled must
  // never be served publicly.
  const blocked = campaignBlockedReason(campaign);
  if (blocked) {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  return NextResponse.json({
    campaign: {
      code: campaign.code,
      name: campaign.name,
      type: campaign.type,
      otpVerificationRequired: campaign.otpVerificationRequired,
      startMediaUrl: campaign.startMediaUrl,
      startMediaType: campaign.startMediaType,
      startDurationSeconds: campaign.startDurationSeconds,
      landingMediaUrl: campaign.landingMediaUrl,
      landingMediaType: campaign.landingMediaType,
      musicUrl: campaign.musicUrl,
      musicDurationSeconds: campaign.musicDurationSeconds,
      logoUrl: campaign.logoUrl,
      organizerName: campaign.organizerName,
      subtitle: campaign.subtitle,
      description: campaign.description,
      themeColor: campaign.themeColor,
      ctaText: campaign.ctaText,
      estimatedMinutes: campaign.estimatedMinutes,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      prizes: campaign.prizes,
      rules: campaign.rules,
      faq: campaign.faq,
      footerLinks: campaign.footerLinks,
    },
  });
}
