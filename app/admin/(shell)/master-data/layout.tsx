import { redirect } from "next/navigation";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { MasterDataTabs } from "@/components/admin/MasterDataTabs";

/**
 * Master Data is Super-Admin-only — it deliberately combines every Event
 * Partner's data with the platform's own, so an Event Partner must never
 * reach it. The parent app/admin/(shell)/layout.tsx already confirmed
 * *some* admin session exists (and that check now also accepts
 * EVENT_PARTNER/PARTNER_ADMIN sessions so they can reach /admin at all —
 * see lib/require-admin.ts's doc comment); this layout narrows further
 * with requirePlatformAdminSession(), the same guard
 * app/api/organizations/route.ts and the Event Approvals section use to
 * stay platform-only. The nav link in components/admin/AdminShell.tsx is
 * also only ever added to PLATFORM_NAV, never PARTNER_NAV — hidden AND
 * enforced server-side, matching this codebase's existing pattern for
 * every other Super-Admin-only section.
 */
export default async function MasterDataLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePlatformAdminSession();
  if (!session) {
    redirect("/admin/dashboard");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-ink-900">Master Data</h1>
        <p className="mt-1 text-sm text-ink-500">
          Every booking, competition entry, and walk-in across every event — Super Admin and Event Partner alike.
        </p>
      </div>
      <MasterDataTabs />
      {children}
    </div>
  );
}
