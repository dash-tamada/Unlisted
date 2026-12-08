import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth";
import { getCustomerSessionFromCookieStore } from "./customer-auth";
import { getStaffSessionFromCookieStore } from "./staff-auth";
import { ROLES } from "./permissions-constants";

export type AdminSession = {
  user: { id: string; email?: string | null; name?: string | null };
  /** "nextauth" for a normal Admin login, "customer" for a phone-number
   *  account flagged Customer.isAdmin. Most callers don't need this, but
   *  it's here for anything that wants to tell the two apart (e.g. audit
   *  logging later). */
  via: "nextauth" | "customer" | "mobile-user";
  /** Set only for the "mobile-user" path — the StaffUser's own role
   *  ("ADMIN" | "EVENT_PARTNER" | "PARTNER_ADMIN") and organizationId, so
   *  callers that need to tell a platform Admin apart from an Event
   *  Partner/Partner Admin sharing this same /admin shell don't have to
   *  re-look-up the StaffUser themselves. Undefined for "nextauth"/
   *  "customer" sessions, which are always unrestricted platform access. */
  staffRole?: "ADMIN" | "EVENT_PARTNER" | "PARTNER_ADMIN";
  organizationId?: string | null;
};

/**
 * Guards admin-only API routes and the /admin page shell. Every
 * /api/campaigns, /api/upload, /api/dashboard, /api/advertisements, and
 * export route must call this before touching data, since middleware.ts
 * no longer exists (see app/admin/(shell)/layout.tsx for the page-level
 * equivalent of this same check).
 *
 * Accepts a normal NextAuth Admin session (email/password), a signed-in
 * storefront Customer flagged isAdmin (see Customer.isAdmin in
 * prisma/schema.prisma), OR a StaffUser signed in via the mobile+OTP
 * /staff/login flow whose role is ADMIN, EVENT_PARTNER, or PARTNER_ADMIN.
 * The latter two are the Event Partner portal: same /admin shell, same
 * routes, no separate login page — every route this session reaches must
 * still call requireOrganizationAccess()/authorizeCampaignAction() (see
 * lib/permissions.ts) to scope what an Event Partner/Partner Admin can
 * actually see and do, since this function alone only answers "can this
 * request reach /admin at all", not "which campaigns can it touch".
 */
export async function requireAdminSession(): Promise<AdminSession | null> {
  const session = await getServerSession(authOptions);
  if (session?.user) {
    return { user: session.user as { id: string; email?: string | null; name?: string | null }, via: "nextauth" };
  }

  const customer = await getCustomerSessionFromCookieStore(cookies());
  if (customer?.isAdmin) {
    const label = customer.mobile ? `+91 ${customer.mobile.slice(-10)}` : customer.loginEmail ?? customer.id;
    return { user: { id: customer.id, name: `Admin (${label})` }, via: "customer" };
  }

  const mobileUser = await getStaffSessionFromCookieStore(cookies());
  if (mobileUser && (mobileUser.role === ROLES.ADMIN || mobileUser.role === ROLES.EVENT_PARTNER || mobileUser.role === ROLES.PARTNER_ADMIN)) {
    // A suspended/disabled Event Partner organization loses portal access
    // outright (spec section 22) — checked here, once, rather than in every
    // individual route. Platform ADMIN staff rows have no organizationId
    // and are never subject to this check.
    if (mobileUser.role !== ROLES.ADMIN) {
      // An org-scoped partner role with NO organization is a denial, not a
      // "nothing to check". StaffUser.organizationId is ON DELETE SET NULL,
      // so deleting an Organization leaves its EVENT_PARTNER/PARTNER_ADMIN
      // accounts intact with a null org — and skipping the check here would
      // grant such an orphaned token a full, unscoped /admin session (GO-04).
      if (!mobileUser.organizationId) return null;
      const { prisma } = await import("./prisma");
      const org = await prisma.organization.findUnique({ where: { id: mobileUser.organizationId }, select: { status: true } });
      if (!org || org.status !== "ACTIVE") return null;
    }
    return {
      user: { id: mobileUser.id, name: mobileUser.name },
      via: "mobile-user",
      staffRole: mobileUser.role as "ADMIN" | "EVENT_PARTNER" | "PARTNER_ADMIN",
      organizationId: mobileUser.organizationId,
    };
  }

  return null;
}

/**
 * Guards routes that must stay Super-Admin-only even though
 * requireAdminSession() itself now also accepts Event Partner/Partner
 * Admin sessions (so they can reach /admin at all). Use this — never a
 * bare `if (!(await requireAdminSession()))` — for actions an Event
 * Partner must never be able to take on their own account or anyone
 * else's: approving/rejecting events, listing or managing OTHER
 * organizations, suspending/enabling a partner's account. A bare
 * requireAdminSession() check here would let an Event Partner approve
 * their own submission or browse every other partner's company profile.
 */
export async function requirePlatformAdminSession(): Promise<AdminSession | null> {
  const admin = await requireAdminSession();
  if (!admin) return null;
  if (admin.staffRole && admin.staffRole !== "ADMIN") return null;
  return admin;
}
