import { StaticPage } from "@/components/public/StaticPage";
import { prisma } from "@/lib/prisma";
import { SITE_PAGE_DEFAULTS } from "@/lib/site-page-defaults";

// No dynamic segments/cookies here, so Next.js would otherwise cache this —
// force-dynamic keeps it in sync with whatever an admin last saved in
// Settings > Site Pages.
export const dynamic = "force-dynamic";

export default async function CancellationPolicyPage() {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "singleton" } });

  return (
    <StaticPage
      title="Cancellation Policy"
      content={settings?.cancellationPolicyContent || null}
      fallback={SITE_PAGE_DEFAULTS.cancellationPolicyContent}
    />
  );
}
