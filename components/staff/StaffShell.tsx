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
    <div className="admin-ui min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-gold-500/20 bg-brand-700">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5">
          <Link href="/staff" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-gold-500/50 text-gold-500">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.28em] text-gold-500">Staff Portal</p>
              <p className="mt-0.5 text-[12px] leading-tight text-mist-100">{staffName}</p>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            {showAdminLink && (
              <Link
                href="/admin/dashboard"
                className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-blush-300 hover:bg-white/[0.06] hover:text-gold-400"
              >
                <LayoutDashboard className="h-3.5 w-3.5" /> Admin Panel
              </Link>
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-blush-300 hover:bg-white/[0.06] hover:text-gold-400"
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
