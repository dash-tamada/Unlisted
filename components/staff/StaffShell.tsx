"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutDashboard, LogOut, ShieldCheck } from "lucide-react";
import { isPortalRole } from "@/lib/permissions-constants";

export function StaffShell({
  children,
  staffName,
  staffRole,
}: {
  children: React.ReactNode;
  staffName: string;
  /** StaffUser.role — an ADMIN / EVENT_PARTNER / PARTNER_ADMIN gets a link
   *  back to the admin panel, since this portal is not their whole account. */
  staffRole?: string | null;
}) {
  const router = useRouter();
  const showAdminLink = isPortalRole(staffRole);

  async function handleLogout() {
    await fetch("/api/staff/logout", { method: "POST" });
    router.push("/staff/login");
    router.refresh();
  }

  return (
    <div className="min-h-dvh bg-mist-50">
      <header className="sticky top-0 z-20 border-b border-mist-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5">
          <Link href="/staff" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="font-display text-sm font-semibold leading-tight text-ink-900">Staff Portal</p>
              <p className="text-[11px] leading-tight text-ink-500">{staffName}</p>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            {showAdminLink && (
              <Link
                href="/admin/dashboard"
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-ink-500 hover:bg-mist-100 hover:text-ink-900"
              >
                <LayoutDashboard className="h-3.5 w-3.5" /> Admin Panel
              </Link>
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-ink-500 hover:bg-mist-100 hover:text-danger"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}
