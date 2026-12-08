import { prisma } from "@/lib/prisma";
import { Unavailable } from "@/components/public/Unavailable";
import { StartScreen } from "@/components/public/StartScreen";
import { asMediaType } from "@/lib/media-type";

export default async function CampaignStartPage({ params }: { params: { code: string } }) {
  const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });

  if (!campaign || campaign.status !== "LIVE") {
    return <Unavailable />;
  }

  if (!campaign.startMediaUrl || !campaign.startMediaType) {
    return <Unavailable message="This campaign has not finished setup yet. Please check back soon." />;
  }

  return (
    <StartScreen
      code={campaign.code}
      mediaUrl={campaign.startMediaUrl}
      mediaType={asMediaType(campaign.startMediaType)}
      durationSeconds={campaign.startDurationSeconds}
      musicUrl={campaign.musicUrl}
    />
  );
}
