import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { StaffUser } from "@prisma/client";
import { prisma } from "./prisma";
import { requireAdminSession } from "./require-admin";
import { requireStaffSession, getStaffSessionFromCookieStore } from "./staff-auth";
import { ROLES, type Role, CAPABILITIES, type Capability, ROLE_CAPABILITIES } from "./permissions-constants";

/**
 * Central role/permission model for the Event Partner organization
 * structure — see prisma/schema.prisma's Organization model and the
 * StaffUser.role/organizationId/permissions comments for the data this
 * sits on top of.
 *
 * Before this feature, authorization in this codebase was effectively
 * binary: requireAdminSession() (any admin, full access to every campaign)
 * or requireStaffAssignment() (any staff/partner, full access to any
 * campaign they're personally assigned to, with no concept of "their
 * organization's data only"). Neither of those checks changes — this file
 * adds a layer *on top*: every route that should now be scoped to "this
 * Event Partner's own organization only" must additionally call
 * requireOrganizationAccess() below. Existing routes that don't call it
 * keep behaving exactly as before (any platform admin, any campaign).
 *
 * The role/capability constants themselves live in
 * lib/permissions-constants.ts (re-exported below) — a plain, import-free
 * file so Client Components can pull in ROLE_LABELS etc. without also
 * dragging this file's server-only imports (prisma, require-admin's
 * next/headers usage, staff-auth's crypto usage) into their bundle. Import
 * from here as before for any server-side code; only genuinely
 * client-side code should import lib/permissions-constants.ts directly.
 */

export * from "./permissions-constants";

/** Either the platform's own NextAuth/Customer.isAdmin identity (unlimited
 *  access, matching today's behavior exactly) or an organization-scoped
 *  StaffUser row (Event Partner / Partner Admin / Staff / Gate Staff, or a
 *  StaffUser promoted to platform ADMIN). */
export type Actor = { kind: "platform-admin"; id: string; name?: string | null } | { kind: "staff"; staffUser: StaffUser };

/** Resolves whichever of the app's session types is present on this
 *  request — platform admin first (matches requireAdminSession's own
 *  precedence), then the staff cookie. Use this instead of calling
 *  requireAdminSession()/requireStaffSession() separately when a route
 *  needs to authorize BOTH platform admins and org-scoped staff against the
 *  same resource (most of the new ticketing/analytics/gate routes do). */
export async function resolveActor(req: NextRequest): Promise<Actor | null> {
  const admin = await requireAdminSession();
  // A true platform-wide admin: NextAuth login, Customer.isAdmin, or a
  // mobile-OTP StaffUser whose OWN role is ADMIN (requireAdminSession's
  // via === "mobile-user" branch with staffRole "ADMIN" — see
  // lib/require-admin.ts). staffRole is undefined for the first two, which
  // always meant unrestricted access and still does.
  //
  // CRITICAL: requireAdminSession() also now succeeds for EVENT_PARTNER/
  // PARTNER_ADMIN sessions (added so those roles can reach /admin at all —
  // see require-admin.ts's doc comment). Those must NOT be treated as
  // platform-admin here — every org-scoping check in this file
  // (requireOrganizationAccess, hasCapability, etc.) short-circuits to
  // "always allowed, any organization" for kind: "platform-admin", so
  // misclassifying an Event Partner this way silently hands them every
  // other partner's events, dashboard totals, and staff roster. They fall
  // through to the staffUser lookup below instead, which returns the real
  // StaffUser row (organizationId, permissions) needed to scope them
  // correctly.
  if (admin && (!admin.staffRole || admin.staffRole === "ADMIN")) {
    return { kind: "platform-admin", id: admin.user.id, name: admin.user.name };
  }

  const staffUser = await requireStaffSession(req);
  if (staffUser) return { kind: "staff", staffUser };

  return null;
}

/** Server-Component equivalent of resolveActor() — resolves the same Actor from
 *  the request cookies via next/headers, so a page (which has no NextRequest)
 *  can fetch org-scoped data during SSR. Mirrors resolveActor's precedence
 *  exactly, including the CRITICAL rule that an EVENT_PARTNER/PARTNER_ADMIN
 *  admin session is NOT a platform-admin (it falls through to the staff row so
 *  org scoping applies). */
export async function resolveActorFromCookies(): Promise<Actor | null> {
  const admin = await requireAdminSession();
  if (admin && (!admin.staffRole || admin.staffRole === "ADMIN")) {
    return { kind: "platform-admin", id: admin.user.id, name: admin.user.name };
  }

  const staffUser = await getStaffSessionFromCookieStore(cookies());
  if (staffUser) return { kind: "staff", staffUser };

  return null;
}

/** True if this actor has the given capability, anywhere. Does NOT check
 *  which organization/campaign — pair with requireOrganizationAccess() for
 *  resource-scoped routes. */
export function hasCapability(actor: Actor, capability: Capability): boolean {
  if (actor.kind === "platform-admin") return true;

  const role = actor.staffUser.role as Role;
  // A StaffUser row can itself carry role "ADMIN" (see require-admin.ts's
  // third check) — that path already grants full requireAdminSession()
  // access, so it gets the same unconditional bypass here for consistency.
  if (role === "ADMIN" || role === "SUPER_ADMIN") return true;

  if (role === "STAFF") {
    const granted = Array.isArray(actor.staffUser.permissions) ? (actor.staffUser.permissions as string[]) : [];
    return granted.includes(capability);
  }

  return (ROLE_CAPABILITIES[role] ?? []).includes(capability);
}

/** Confirms an org-scoped actor's organization actually owns the given
 *  campaign — the core multi-tenant boundary check (spec: "Event Partner
 *  cannot access another partner's data", enforced server-side, never
 *  trusting a campaignId/organizationId sent from the frontend). Platform
 *  admins (and StaffUser role ADMIN) always pass, matching
 *  requireAdminSession's existing "any admin, any campaign" behavior — this
 *  function only ever *restricts* org-scoped roles, it never grants access
 *  a platform admin didn't already have. */
export async function requireOrganizationAccess(actor: Actor, campaignId: string): Promise<boolean> {
  if (actor.kind === "platform-admin") return true;
  const role = actor.staffUser.role as Role;
  if (role === "ADMIN" || role === "SUPER_ADMIN") return true;

  if (!actor.staffUser.organizationId) return false;

  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { organizationId: true } });
  if (!campaign || !campaign.organizationId) return false; // platform-owned campaign — org-scoped roles never get implicit access
  return campaign.organizationId === actor.staffUser.organizationId;
}

/** Gate-level restriction on top of requireOrganizationAccess(). Only
 *  GATE_STAFF is ever actually restricted by this — every other role that
 *  passes requireOrganizationAccess() for the gate's campaign may act on
 *  any of that campaign's gates (spec section 8 only calls out gate
 *  scoping for Gate Staff specifically: "A Gate A staff member should not
 *  be able to validate a Gate B-only ticket unless explicitly granted
 *  permission"). Callers should still call requireOrganizationAccess() for
 *  the gate's campaignId separately — this only answers the gate-specific
 *  half of the question. */
export async function requireGateAccess(actor: Actor, gateId: string): Promise<boolean> {
  if (actor.kind === "platform-admin") return true;
  const role = actor.staffUser.role as Role;
  if (role !== "GATE_STAFF") return true;

  const assignment = await prisma.staffGateAssignment.findFirst({ where: { staffId: actor.staffUser.id, gateId } });
  return !!assignment;
}

/** One-call combo of resolveActor + hasCapability + requireOrganizationAccess
 *  — the shape nearly every campaign-scoped admin/partner route needs.
 *  Returns the resolved actor on success, or a ready-to-return
 *  NextResponse on failure (401/403), so a route can just do:
 *    const auth = await authorizeCampaignAction(req, campaignId, CAPABILITIES.X);
 *    if ("error" in auth) return auth.error;
 */
export async function authorizeCampaignAction(
  req: NextRequest,
  campaignId: string,
  capability: Capability
): Promise<{ actor: Actor } | { error: NextResponse }> {
  const actor = await resolveActor(req);
  if (!actor) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  if (actor.kind === "staff") {
    if (!hasCapability(actor, capability)) {
      return { error: NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 }) };
    }
    if (!(await requireOrganizationAccess(actor, campaignId))) {
      return { error: NextResponse.json({ error: "You don't have access to that event." }, { status: 403 }) };
    }
  }

  return { actor };
}

/** Same shape as authorizeCampaignAction, for routes that aren't scoped to
 *  one specific event/campaignId — the Campaign (WhatsApp broadcast) admin
 *  section (app/api/admin/broadcasts/*): a broadcast's audience can span
 *  several events at once, so there's no single campaignId to check
 *  requireOrganizationAccess() against. Checks capability only; the caller
 *  is responsible for scoping its own query/mutation to
 *  `actor.staffUser.organizationId` when `actor.kind === "staff"` (a
 *  platform-admin actor is never restricted). See
 *  broadcastOrganizationScope() below for the common "which organizationId
 *  values can this actor see" filter every one of those routes needs. */
export async function authorizeCapability(
  req: NextRequest,
  capability: Capability
): Promise<{ actor: Actor } | { error: NextResponse }> {
  const actor = await resolveActor(req);
  if (!actor) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  if (actor.kind === "staff" && !hasCapability(actor, capability)) {
    return { error: NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 }) };
  }

  return { actor };
}

/** The organizationId this actor may see Campaign-broadcast resources
 *  (WhatsAppBroadcast rows, CompanyContact rows, and the list of past
 *  events to pick from) under: `undefined` means "no restriction, see
 *  everything" (a platform admin/ADMIN/SUPER_ADMIN), a string means
 *  "only this organization's rows" (an Event Partner/Partner Admin/STAFF
 *  actor). This is the one place that distinction is computed, so every
 *  broadcast route filters identically — see each route's own use of it in
 *  a Prisma `where`. An org-scoped actor with no organizationId at all
 *  (shouldn't normally happen — see requireOrganizationAccess's own
 *  comment) resolves to a filter that can never match any real row, rather
 *  than accidentally falling through to "see everything". */
export function broadcastOrganizationScope(actor: Actor): { restricted: false } | { restricted: true; organizationId: string } {
  if (actor.kind === "platform-admin") return { restricted: false };
  const role = actor.staffUser.role as Role;
  if (role === "ADMIN" || role === "SUPER_ADMIN") return { restricted: false };
  return { restricted: true, organizationId: actor.staffUser.organizationId || "__none__" };
}
