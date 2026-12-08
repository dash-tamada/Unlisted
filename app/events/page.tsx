import { Suspense } from "react";
import { AllEventsClient } from "@/components/public/AllEventsClient";
import { getStorefrontCampaigns } from "@/lib/public-campaigns";

// Same reasoning as the homepage — no dynamic segments/cookies here, so
// without this Next.js could statically cache the page and never reflect
// newly published campaigns.
export const dynamic = "force-dynamic";

export default async function AllEventsPage() {
  const { live, upcoming, past } = await getStorefrontCampaigns();

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-background font-sans text-on-background antialiased">
      <Suspense fallback={null}>
        <AllEventsClient live={live} upcoming={upcoming} past={past} />
      </Suspense>
    </div>
  );
}
