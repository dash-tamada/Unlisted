import { StaticPage } from "@/components/public/StaticPage";
import { prisma } from "@/lib/prisma";

// No dynamic segments/cookies here, so Next.js would otherwise cache this —
// force-dynamic keeps it in sync with whatever an admin last saved in
// Settings > Site Pages.
export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "singleton" } });

  return (
    <StaticPage
      title="Contact"
      content={settings?.contactContent || null}
      fallback="Contact details haven't been added yet."
    />
  );
}
