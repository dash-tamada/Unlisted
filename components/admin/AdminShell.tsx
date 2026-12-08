"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UnlisteddSymbol, UnlisteddWordmark } from "@/components/brand/UnlisteddLogo";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  Megaphone,
  PlusCircle,
  Settings,
  LogOut,
  ShieldCheck,
  Image as ImageIcon,
  Menu,
  X,
  Building2,
  ClipboardCheck,
  Users as UsersIcon,
  Database,
  Sparkles,
  Send,
} from "lucide-react";
import { cn } from "@/lib/cn";

// Platform Admin (NextAuth/Customer.isAdmin/StaffUser role ADMIN) — every
// event on the platform, plus the platform-only sections requirement 26
// explicitly says an Event Partner must never see (Advertisements, Users,
// Global/platform Settings). "Event Partners"/"Event Approvals" are the
// Super Admin's view into every organization's accounts and pending events
// (spec section 27) — distinct from the Partner nav below, which only ever
// shows that one signed-in organization's own data.
const PLATFORM_NAV = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/events", label: "Events", icon: Megaphone },
  { href: "/admin/events/new", label: "Create Event", icon: PlusCircle },
  { href: "/admin/on-ground-activities", label: "On Ground Activities", icon: Sparkles },
  // WhatsApp broadcast-to-contact-list feature — deliberately NOT the same
  // underlying concept as an "Event" (Campaign model) despite the label:
  // see prisma/schema.prisma's WhatsAppBroadcast doc comment. Visible to
  // both Super Admin (every organization's + Master Data contacts) and
  // Event Partner (their own org's contacts only) — see PARTNER_NAV below —
  // gated server-side by CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST either way.
  { href: "/admin/broadcasts", label: "Campaign", icon: Send },
  { href: "/admin/event-approvals", label: "Event Approvals", icon: ClipboardCheck },
  { href: "/admin/event-partners", label: "Event Partners", icon: Building2 },
  // Combines every organization's bookings/competitions/walk-ins/customers
  // in one place (see app/admin/(shell)/master-data/layout.tsx) — Super
  // Admin only, same reasoning as Event Approvals/Event Partners above, so
  // this deliberately never appears in PARTNER_NAV below.
  { href: "/admin/master-data", label: "Master Data", icon: Database },
  { href: "/admin/advertisements", label: "Advertisements", icon: ImageIcon },
  { href: "/admin/staff", label: "Users", icon: ShieldCheck },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

// Event Partner / Partner Admin — spec section 26. Deliberately excludes
// Advertisements, platform Users, Event Approvals and Event Partners (those
// are Super-Admin-only views into every organization) — an Event Partner
// only ever sees their own company's data, enforced server-side by every
// route these pages call (requireOrganizationAccess()), not just by hiding
// these links.
const PARTNER_NAV = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/events", label: "Events", icon: Megaphone },
  { href: "/admin/events/new", label: "Create Event", icon: PlusCircle },
  { href: "/admin/on-ground-activities", label: "On Ground Activities", icon: Sparkles },
  { href: "/admin/broadcasts", label: "Campaign", icon: Send },
  { href: "/admin/staff", label: "Staff", icon: UsersIcon },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

function NavLinks({
  pathname,
  onNavigate,
  nav,
}: {
  pathname: string | null;
  onNavigate?: () => void;
  nav: typeof PLATFORM_NAV;
}) {
  return (
    <nav className="flex-1 space-y-1 px-3 py-2">
      {nav.map((item) => {
        const active = pathname === item.href || (item.href !== "/admin/events" && pathname?.startsWith(item.href));
        const isCampaigns = item.href === "/admin/events" && pathname?.startsWith("/admin/events") && pathname !== "/admin/events/new";
        const isActive = item.href === "/admin/events" ? isCampaigns : active;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200",
              isActive ? "bg-brand-500 text-mist-100 shadow-soft" : "text-ink-600 hover:bg-mist-100 hover:text-ink-900"
            )}
          >
            <item.icon className="h-4.5 w-4.5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountFooter({ adminName }: { adminName?: string | null }) {
  return (
    <div className="border-t border-mist-200/70 px-3 py-4">
      <div className="flex items-center gap-3 rounded-xl px-3 py-2.5">
        <Link href="/admin/settings" className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
            {(adminName || "A").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink-900 hover:text-brand-600">{adminName || "Administrator"}</p>
          </div>
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/admin/login" })}
          className="rounded-lg p-2 text-ink-500 hover:bg-mist-100 hover:text-danger transition-colors"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function AdminShell({
  children,
  adminName,
  staffRole,
}: {
  children: React.ReactNode;
  adminName?: string | null;
  /** From AdminSession.staffRole (see lib/require-admin.ts) — undefined for
   *  a platform NextAuth/Customer.isAdmin session or a StaffUser role
   *  ADMIN, in which case this renders the full platform shell exactly as
   *  before this feature existed. "EVENT_PARTNER"/"PARTNER_ADMIN" switches
   *  to the scoped Event Partner portal nav — same shell, same pages,
   *  fewer/renamed links. */
  staffRole?: "ADMIN" | "EVENT_PARTNER" | "PARTNER_ADMIN";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isPartner = staffRole === "EVENT_PARTNER" || staffRole === "PARTNER_ADMIN";
  const nav = isPartner ? PARTNER_NAV : PLATFORM_NAV;

  // Close the mobile drawer automatically whenever the route changes.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // First-login gate (spec section 2): an Event Partner/Partner Admin whose
  // company profile isn't complete yet is bounced to Settings from anywhere
  // else in the portal. Only ever checked for partner roles — a platform
  // admin never has an "own organization" to complete. The Settings page
  // itself is exempt so the redirect doesn't loop.
  useEffect(() => {
    if (!isPartner || pathname === "/admin/settings") return;
    fetch("/api/admin/session")
      .then((r) => r.json())
      .then((d) => {
        if (d.kind === "partner" && !d.companySetupCompleted) {
          router.replace("/admin/settings");
        }
      })
      .catch(() => {});
  }, [isPartner, pathname, router]);

  return (
    <div className="min-h-screen bg-mist-50">
      {/* Mobile / tablet top bar — the sidebar below is desktop-only (lg:flex),
          so anything under 1024px needs its own way to open navigation. */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-mist-200 bg-white px-4 py-3 lg:hidden">
        <Link href="/admin/dashboard" className="flex items-center gap-2.5 text-brand-500" aria-label="UNLISTEDD admin home">
          <UnlisteddSymbol className="h-8 w-auto shrink-0" />
          <UnlisteddWordmark className="h-[14px] w-auto" />
        </Link>
        <button
          onClick={() => setDrawerOpen(true)}
          className="rounded-lg p-2 text-ink-600 hover:bg-mist-100"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile / tablet slide-in drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/40" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between px-4 py-4">
              <div className="flex items-center gap-2.5">
                <UnlisteddSymbol className="h-9 w-auto shrink-0 text-brand-500" />
                <div>
                  <UnlisteddWordmark title="UNLISTEDD" className="h-[14px] w-auto text-brand-500" />
                  <p className="mt-1 text-[11px] text-ink-500">{isPartner ? "Event Partner Portal" : "Event Platform"}</p>
                </div>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="rounded-lg p-2 text-ink-500 hover:bg-mist-100" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks pathname={pathname} onNavigate={() => setDrawerOpen(false)} nav={nav} />
            <AccountFooter adminName={adminName} />
          </div>
        </div>
      )}

      <div className="flex">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-mist-200 bg-white lg:flex">
          <div className="flex items-center gap-3 px-6 py-6">
            <UnlisteddSymbol className="h-10 w-auto shrink-0 text-brand-500" />
            <div>
              <UnlisteddWordmark title="UNLISTEDD" className="h-4 w-auto text-brand-500" />
              <p className="mt-1 text-[11px] text-ink-500">{isPartner ? "Event Partner Portal" : "Event Platform"}</p>
            </div>
          </div>

          <NavLinks pathname={pathname} nav={nav} />
          <AccountFooter adminName={adminName} />
        </aside>

        <div className="flex-1 lg:pl-64">
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:px-8 md:py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
