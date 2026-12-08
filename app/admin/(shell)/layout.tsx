import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireAdminSession } from "@/lib/require-admin";
import { Providers } from "@/app/providers";
import { AdminShell } from "@/components/admin/AdminShell";

// /admin protection used to live in middleware.ts (Edge runtime,
// next-auth/middleware). It moved here because requireAdminSession() now
// also accepts a Customer.isAdmin session, whose HMAC cookie is verified
// with Node's crypto.createHmac — unavailable in the Edge runtime. Every
// other page guard in this app (see app/staff/(shell)/layout.tsx) already
// used this same page-level-guard pattern for the same reason, so this
// just brings /admin in line with it.
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  // Passed to SessionProvider so it doesn't fetch /api/auth/session on the
  // client. Null for the mobile-OTP (Event Partner) and Customer.isAdmin
  // session kinds, which aren't NextAuth sessions — exactly as useSession()
  // already saw them; the settings page falls back to /api/admin/session for
  // those, unchanged.
  const nextAuthSession = await getServerSession(authOptions);

  return (
    <Providers session={nextAuthSession}>
      <AdminShell adminName={session!.user.name} staffRole={session!.staffRole}>
        {children}
      </AdminShell>
    </Providers>
  );
}
