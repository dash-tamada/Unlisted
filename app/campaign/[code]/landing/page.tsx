import { prisma } from "@/lib/prisma";
import { Unavailable } from "@/components/public/Unavailable";
import { LandingScreen } from "@/components/public/LandingScreen";
import { asMediaType } from "@/lib/media-type";

export default async function CampaignLandingPage({ params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({
    where: { code: params.code.toUpperCase() },
    include: { _count: { select: { questions: true } } },
  });

  if (!campaign || campaign.status !== "LIVE") {
    return <Unavailable />;
  }

  return (
    <LandingScreen
      code={campaign.code}
      name={campaign.name}
      logoUrl={campaign.logoUrl}
      organizerName={campaign.organizerName}
      subtitle={campaign.subtitle}
      description={campaign.description}
      themeColor={campaign.themeColor}
      ctaText={campaign.ctaText}
      estimatedMinutes={campaign.estimatedMinutes}
      startDate={campaign.startDate ? campaign.startDate.toISOString() : null}
      endDate={campaign.endDate ? campaign.endDate.toISOString() : null}
      prizes={(campaign.prizes as { title: string; description?: string }[] | null) || null}
      rules={(campaign.rules as string[] | null) || null}
      faq={(campaign.faq as { question: string; answer: string }[] | null) || null}
      footerLinks={(campaign.footerLinks as { label: string; url: string }[] | null) || null}
      questionCount={campaign._count.questions}
      campaignType={campaign.type === "SPIN_WHEEL" ? "SPIN_WHEEL" : "QUIZ"}
      mediaUrl={campaign.landingMediaUrl}
      mediaType={campaign.landingMediaType ? asMediaType(campaign.landingMediaType) : null}
      musicUrl={campaign.musicUrl}
      musicDurationSeconds={campaign.musicDurationSeconds}
    />
  );
}
