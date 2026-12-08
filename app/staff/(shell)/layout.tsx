import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getStaffSessionFromCookieStore } from "@/lib/staff-auth";
import { StaffShell } from "@/components/staff/StaffShell";

export default async function StaffShellLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaffSessionFromCookieStore(cookies());
  if (!staff) {
    redirect("/staff/login");
  }

  // The role is passed through so the shell can offer a way back to /admin
  // for an account whose real home is there. Deliberately NOT a redirect: a
  // platform Admin or Event Partner may genuinely want the walk-in desk,
  // scanner or gift counter, and bouncing them out would lock them off
  // those tools entirely.
  return (
    <StaffShell staffName={staff!.name} staffRole={staff!.role}>
      {children}
    </StaffShell>
  );
}
