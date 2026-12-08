"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, CalendarDays, Ticket } from "lucide-react";
import { cn } from "@/lib/cn";

/** Floating bottom tab bar, phones only.
 *
 *  Every destination here is a route that already exists — Home, the full
 *  events listing, and My Bookings. A tab bar that leads somewhere empty is
 *  worse than no tab bar, so this deliberately has three real tabs rather
 *  than padding it out to match a reference screenshot's count.
 *
 *  Rendered as a floating pill rather than a full-width bar so the page's
 *  own background still reads underneath it at the screen edges, and given
 *  its own safe-area padding so it clears the iOS home indicator and
 *  Android's gesture bar instead of sitting under them. Pages that render
 *  it must reserve matching space at the bottom (`pb-28 md:pb-0`) or the
 *  last row of content ends up permanently behind it. */
const TABS = [
  { href: "/", label: "Home", icon: Home, match: (p: string) => p === "/" },
  { href: "/events", label: "Events", icon: CalendarDays, match: (p: string) => p.startsWith("/events") },
  { href: "/bookings", label: "Bookings", icon: Ticket, match: (p: string) => p.startsWith("/bookings") },
];

export function MobileTabBar() {
  const pathname = usePathname() || "/";

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="flex items-center gap-1 rounded-full border border-glass-stroke bg-surface-container-high/95 p-1.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-[76px] flex-col items-center gap-1 rounded-full px-4 py-2 transition-colors",
                active ? "bg-surface-container-highest text-on-surface" : "text-on-surface-variant"
              )}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} />
              <span className="font-ui text-[11px] font-semibold leading-none">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
