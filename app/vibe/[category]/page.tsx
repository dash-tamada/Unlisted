import { notFound } from "next/navigation";
import { VibeCoverPage } from "@/components/public/VibeCoverPage";
import { VIBE_LABELS } from "@/lib/vibes";
import { getStorefrontCampaigns } from "@/lib/public-campaigns";

// Same reasoning as the homepage/events page — re-query on every request so
// a newly published or re-tagged campaign shows up immediately.
export const dynamic = "force-dynamic";

export default async function VibePage({ params }: { params: { category: string } }) {
  const decoded = decodeURIComponent(params.category);
  const label = VIBE_LABELS.find((l) => l.toLowerCase() === decoded.toLowerCase());
  if (!label) notFound();

  const { live, upcoming } = await getStorefrontCampaigns();
  const needle = label.toLowerCase();
  const events = [...live, ...upcoming].filter((e) => e.category?.toLowerCase() === needle);

  return <VibeCoverPage label={label} events={events} />;
}
