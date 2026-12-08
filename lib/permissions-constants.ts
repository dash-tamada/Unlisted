/**
 * Client-safe half of the role/permission model — plain constants and
 * types only, zero imports of prisma/require-admin/staff-auth (or anything
 * else that touches next/headers, crypto, or a DB connection). Split out
 * of lib/permissions.ts specifically so a Client Component (e.g. the Users
 * admin page, which needs ROLE_LABELS/ALL_STAFF_PERMISSIONS to render its
 * role picker) can import these values without also pulling in
 * lib/permissions.ts's server-only functions — that used to happen
 * because it was all one file, and Next.js poisons an entire client
 * bundle the moment ANY server-only import (like require-admin.ts's
 * `next/headers`) shows up anywhere in its module graph, even if the
 * client code never actually calls the offending function.
 *
 * lib/permissions.ts re-exports everything here, so every existing
 * server-side import of "@/lib/permissions" keeps working unchanged —
 * only genuinely client-side code needs to import from this file instead.
 */

export const ROLES = {
  // Reserved for the platform-owner NextAuth Admin / Customer.isAdmin
  // paths (see requireAdminSession) — no StaffUser row is ever created
  // with this value, it's just a label for "unrestricted platform access"
  // used by hasCapability()/requireOrganizationAccess() in lib/permissions.ts.
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  EVENT_PARTNER: "EVENT_PARTNER",
  PARTNER_ADMIN: "PARTNER_ADMIN",
  STAFF: "STAFF",
  GATE_STAFF: "GATE_STAFF",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const STAFF_ASSIGNABLE_ROLES: Role[] = [ROLES.ADMIN, ROLES.STAFF, ROLES.GATE_STAFF];
export const ORGANIZATION_ROLES: Role[] = [ROLES.EVENT_PARTNER, ROLES.PARTNER_ADMIN, ROLES.STAFF, ROLES.GATE_STAFF];
// Roles an Event Partner/Partner Admin can create from their own Users page
// (see app/api/staff-users/route.ts POST, which already enforces this same
// restriction server-side — this list just drives the frontend picker).
// Never includes EVENT_PARTNER (the org's own "owner" account) or any
// platform role — an org actor can never create another organization or
// escalate to platform access.
export const PARTNER_ASSIGNABLE_ROLES: Role[] = [ROLES.PARTNER_ADMIN, ROLES.STAFF, ROLES.GATE_STAFF];

/**
 * Roles that belong in the /admin shell rather than the /staff portal.
 *
 * ADMIN is a full platform admin that happens to sign in by mobile number
 * instead of email/password (see lib/require-admin.ts) — sending one to
 * /staff strands them on a per-campaign assignment list with none of the
 * platform tools they were given the role for. EVENT_PARTNER/PARTNER_ADMIN
 * share the same /admin shell, scoped to their own organization.
 *
 * Shared rather than re-typed at each entry point: the sign-in page, the
 * storefront header's portal link and the staff shell all have to agree on
 * this list, and they previously didn't — the storefront route sent
 * everyone to /staff regardless of role.
 */
export const PORTAL_ROLES: Role[] = [ROLES.ADMIN, ROLES.EVENT_PARTNER, ROLES.PARTNER_ADMIN];

/** True if this role's home is the /admin shell. Accepts the loose strings
 *  that come back from API responses, so callers don't have to cast. */
export function isPortalRole(role: string | null | undefined): boolean {
  return !!role && (PORTAL_ROLES as string[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  EVENT_PARTNER: "Event Partner",
  PARTNER_ADMIN: "Partner Admin",
  STAFF: "Staff",
  GATE_STAFF: "Gate Staff",
};

// Configurable capability grants for role STAFF only — see
// StaffUser.permissions in prisma/schema.prisma. Every other role's
// capabilities are a fixed set (ROLE_CAPABILITIES below), not read from
// this field.
//
// MANAGE_EVENTS/MANAGE_TICKET_PHASES were added here (Event Partner feature
// set) so an Event Partner can grant an "Event Manager"-style team member
// (role STAFF) the ability to create/edit their own assigned events and
// configure ticket phases, without inventing a whole new role — the spec's
// suggested "Event Manager" / "Support Staff" partner roles are just role
// STAFF with a different permission mix, same as every other configurable
// staff account in this app.
export const STAFF_PERMISSIONS = {
  VIEW_ATTENDEES: "VIEW_ATTENDEES",
  SCAN_TICKETS: "SCAN_TICKETS",
  VIEW_ORDERS: "VIEW_ORDERS",
  MANAGE_CHECKIN: "MANAGE_CHECKIN",
  VIEW_ANALYTICS: "VIEW_ANALYTICS",
  EXPORT_DATA: "EXPORT_DATA",
  MANAGE_EVENTS: "MANAGE_EVENTS",
  MANAGE_TICKET_PHASES: "MANAGE_TICKET_PHASES",
  // Gates the "Feedback & Messages" admin tab: building/editing the
  // feedback form, sending it (and the Custom Message broadcast) to an
  // event's ticket purchasers, and viewing collected responses. Its own
  // permission rather than folded into VIEW_ATTENDEES/EXPORT_DATA because
  // this one can SEND messages to real customers, not just view/export data
  // — a meaningfully bigger grant than "look, don't touch".
  MANAGE_MESSAGING: "MANAGE_MESSAGING",
  // Gates the "Campaign" admin section (WhatsApp broadcast to an
  // uploaded/picked contact list — see prisma/schema.prisma's
  // WhatsAppBroadcast model). Its own permission, separate from
  // MANAGE_MESSAGING, because this one reaches a wider audience than one
  // event's ticket buyers (uploaded lists, other past events' buyers,
  // Master Data contacts) and costs real money per send — an org owner
  // should be able to grant one without the other to a STAFF teammate.
  MANAGE_CAMPAIGN_BROADCAST: "MANAGE_CAMPAIGN_BROADCAST",
} as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS];
export const ALL_STAFF_PERMISSIONS: StaffPermission[] = Object.values(STAFF_PERMISSIONS);

export const STAFF_PERMISSION_LABELS: Record<StaffPermission, string> = {
  VIEW_ATTENDEES: "View attendees",
  SCAN_TICKETS: "Scan tickets",
  VIEW_ORDERS: "View orders",
  MANAGE_CHECKIN: "Manage check-in",
  VIEW_ANALYTICS: "View analytics",
  EXPORT_DATA: "Export attendee data",
  MANAGE_EVENTS: "Create & edit events",
  MANAGE_TICKET_PHASES: "Manage ticket phases",
  MANAGE_MESSAGING: "Send feedback forms & messages",
  MANAGE_CAMPAIGN_BROADCAST: "Run WhatsApp campaign broadcasts",
};

// Full capability list. Deliberately excludes nothing from ADMIN/SUPER_ADMIN
// (unchanged platform access) but always excludes MANAGE_ADVERTISEMENTS and
// MANAGE_GLOBAL_SETTINGS from every Event Partner-side role, per spec:
// "Event Partner should NOT have access to Advertisements or Global
// Settings" — enforced in lib/permissions.ts's hasCapability(), not just
// hidden in the UI.
export const CAPABILITIES = {
  ...STAFF_PERMISSIONS,
  MANAGE_GATES: "MANAGE_GATES",
  MANAGE_TEAM: "MANAGE_TEAM",
  MANAGE_TRACKING_LINKS: "MANAGE_TRACKING_LINKS",
  MANAGE_ADVERTISEMENTS: "MANAGE_ADVERTISEMENTS",
  MANAGE_GLOBAL_SETTINGS: "MANAGE_GLOBAL_SETTINGS",
} as const;

export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];

export const ORG_ROLE_CAPABILITIES: Capability[] = [
  CAPABILITIES.MANAGE_EVENTS,
  CAPABILITIES.MANAGE_TICKET_PHASES,
  CAPABILITIES.MANAGE_GATES,
  CAPABILITIES.MANAGE_TEAM,
  CAPABILITIES.MANAGE_TRACKING_LINKS,
  CAPABILITIES.VIEW_ATTENDEES,
  CAPABILITIES.SCAN_TICKETS,
  CAPABILITIES.VIEW_ORDERS,
  CAPABILITIES.MANAGE_CHECKIN,
  CAPABILITIES.VIEW_ANALYTICS,
  CAPABILITIES.EXPORT_DATA,
  CAPABILITIES.MANAGE_MESSAGING,
  CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST,
];

// Fixed capability sets per role, except STAFF (resolved per-user from
// StaffUser.permissions by hasCapability() instead of this table) and
// SUPER_ADMIN/ADMIN (handled as an unconditional bypass by hasCapability(),
// not listed here, since they're not org-scoped roles at all).
export const ROLE_CAPABILITIES: Partial<Record<Role, Capability[]>> = {
  EVENT_PARTNER: ORG_ROLE_CAPABILITIES,
  PARTNER_ADMIN: ORG_ROLE_CAPABILITIES,
  GATE_STAFF: [CAPABILITIES.SCAN_TICKETS, CAPABILITIES.MANAGE_CHECKIN],
};

// ---------------------------------------------------------------------------
// Event Partner company account status (Organization.status) and the event
// approval workflow (Campaign.approvalStatus) — see prisma/schema.prisma for
// the columns these back. Deliberately two SEPARATE status concepts, never
// merged into Campaign.status ("DRAFT" | "LIVE"): a platform Admin approving
// an event and an Event Partner actually flipping Go Live are different
// actions performed by different people at different times, and conflating
// them into one column would make "approved but not yet live" unrepresentable.
// ---------------------------------------------------------------------------

export const ORGANIZATION_STATUSES = {
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  DISABLED: "DISABLED",
} as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[keyof typeof ORGANIZATION_STATUSES];

export const ORGANIZATION_STATUS_LABELS: Record<OrganizationStatus, string> = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  DISABLED: "Disabled",
};

export const APPROVAL_STATUSES = {
  NOT_SUBMITTED: "NOT_SUBMITTED",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  CHANGES_REQUESTED: "CHANGES_REQUESTED",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  PENDING_REAPPROVAL: "PENDING_REAPPROVAL",
} as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[keyof typeof APPROVAL_STATUSES];

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  NOT_SUBMITTED: "Not Submitted",
  PENDING_APPROVAL: "Pending Approval",
  CHANGES_REQUESTED: "Changes Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PENDING_REAPPROVAL: "Pending Reapproval",
};

// Approval states in which ticket selling must be blocked, regardless of
// Campaign.status — used by both the Go Live route and the public
// checkout/tickets routes so the two can never disagree about what "not yet
// sellable" means. Only APPROVED (and PENDING_REAPPROVAL, which keeps
// selling on the already-approved version until the reapproval lands — see
// the golive route comment) are excluded.
export const APPROVAL_BLOCKS_SALE: ApprovalStatus[] = [
  APPROVAL_STATUSES.NOT_SUBMITTED,
  APPROVAL_STATUSES.PENDING_APPROVAL,
  APPROVAL_STATUSES.CHANGES_REQUESTED,
  APPROVAL_STATUSES.REJECTED,
];
