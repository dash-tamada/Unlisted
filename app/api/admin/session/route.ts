import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/require-admin";

/** Lightweight "who am I, and is my company profile complete" check for
 *  client components that need to branch on role/org state — the mobile+OTP
 *  StaffUser session (Event Partner/Partner Admin) isn't a NextAuth session,
 *  so useSession() from next-auth/react returns nothing for it; this route
 *  is the one place every client component (Settings, AdminShell's
 *  first-login redirect, the campaign detail page's Submit for Approval
 *  button) can ask instead, regardless of which of the three session kinds
 *  requireAdminSession() actually resolved. */
export async function GET() {
  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isPartner = session.staffRole === "EVENT_PARTNER" || session.staffRole === "PARTNER_ADMIN";
  if (!isPartner || !session.organizationId) {
    return NextResponse.json({
      kind: "platform",
      name: session.user.name,
      staffRole: session.staffRole ?? null,
    });
  }

  const org = await prisma.organization.findUnique({
    where: { id: session.organizationId },
    select: { id: true, name: true, status: true, companySetupCompletedAt: true },
  });

  return NextResponse.json({
    kind: "partner",
    name: session.user.name,
    staffRole: session.staffRole,
    organizationId: session.organizationId,
    organizationName: org?.name ?? null,
    organizationStatus: org?.status ?? null,
    companySetupCompleted: !!org?.companySetupCompletedAt,
  });
}
