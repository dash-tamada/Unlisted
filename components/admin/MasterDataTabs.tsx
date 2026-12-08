"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ticket, Trophy, ClipboardList, Users, Contact } from "lucide-react";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/admin/master-data/bookings", label: "Bookings", icon: Ticket },
  { href: "/admin/master-data/competitions", label: "Competitions", icon: Trophy },
  { href: "/admin/master-data/walk-ins", label: "Walk-ins", icon: ClipboardList },
  { href: "/admin/master-data/company-data", label: "Company Data", icon: Contact },
  { href: "/admin/master-data/customers", label: "Customer Master", icon: Users },
] as const;

/** Tab strip for the Super Admin Master Data section — same Link +
 *  usePathname pattern components/admin/AdminShell.tsx already uses for
 *  its own nav. Each tab is its own route (not client-side tab state, the
 *  pattern app/admin/(shell)/events/[id]/page.tsx uses for one
 *  campaign's sub-panels) since these four are independently paginated,
 *  filterable cross-campaign reports, not sub-views of one entity. */
export function MasterDataTabs() {
  const pathname = usePathname();
  return (
    <div className="flex gap-1.5 overflow-x-auto rounded-xl2 border border-mist-200 bg-white p-1.5">
      {TABS.map((tab) => {
        const active = pathname?.startsWith(tab.href) ?? false;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
              active ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-mist-100 hover:text-ink-900"
            )}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
