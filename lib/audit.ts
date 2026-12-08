import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { Actor } from "./permissions";

/**
 * Audit trail (spec section 21) — one place every higher-stakes admin
 * action writes through, instead of each route hand-rolling its own
 * AuditLog.create() call with a slightly different actor-resolution
 * pattern. `actor: null` means SYSTEM (e.g. a ticket phase auto-activating
 * itself when the previous one sells out via lib/ticket-phases.ts — nobody
 * clicked a button, so there's no ADMIN/STAFF actor to attribute it to).
 *
 * Best-effort by design, same tradeoff as lib/analytics.ts's
 * recordAnalyticsEventSafe(): a transient DB hiccup writing an audit row
 * must never fail the real action (creating a phase, changing a role) that
 * triggered it — an occasional missed audit entry is a much smaller
 * problem than blocking core functionality on a side-effect write.
 */

export type AuditActorType = "ADMIN" | "STAFF" | "CUSTOMER" | "SYSTEM";

/**
 * Broader than lib/permissions.ts's `Actor` (platform-admin | staff only)
 * — that's the capability-system shape resolveActor() produces, which
 * doesn't cover a signed-in Customer acting on their own booking, or a
 * plain requireAdminSession()-based session (lib/require-admin.ts's
 * AdminSession — ADMIN/EVENT_PARTNER/PARTNER_ADMIN mobile-user sessions),
 * which several existing routes use instead of resolveActor(). Added for
 * the cancellation/refund routes (app/api/public/orders/[id]/cancel,
 * app/api/campaigns/[id]/orders/[orderId]/cancel), which previously
 * couldn't call writeAuditLog() at all for exactly this reason — see the
 * admin cancel route's own former comment explaining the gap.
 */
export type AuditActorInput =
  | Actor
  | { kind: "customer"; id: string; mobile: string | null }
  | { kind: "admin-session"; id: string; name?: string | null; staffRole?: "ADMIN" | "EVENT_PARTNER" | "PARTNER_ADMIN" }
  | null;

function resolveAuditActor(actor: AuditActorInput): { actorId: string | null; actorType: AuditActorType; actorName: string | null } {
  if (!actor) return { actorId: null, actorType: "SYSTEM", actorName: null };
  if (actor.kind === "platform-admin") return { actorId: actor.id, actorType: "ADMIN", actorName: actor.name ?? null };
  if (actor.kind === "staff") return { actorId: actor.staffUser.id, actorType: "STAFF", actorName: actor.staffUser.name };
  if (actor.kind === "customer")
    return {
      actorId: actor.id,
      actorType: "CUSTOMER",
      // Email+password customers have no mobile — fall back to a short id.
      actorName: actor.mobile ? `+91 ${actor.mobile.slice(-10)}` : `Customer ${actor.id.slice(-6)}`,
    };
  // "admin-session" — an org-scoped EVENT_PARTNER/PARTNER_ADMIN acting via
  // /admin is functionally staff, not a platform admin; an undefined/ADMIN
  // staffRole is the unrestricted platform-admin case, same as today.
  const isOrgStaff = actor.staffRole === "EVENT_PARTNER" || actor.staffRole === "PARTNER_ADMIN";
  return { actorId: actor.id, actorType: isOrgStaff ? "STAFF" : "ADMIN", actorName: actor.name ?? null };
}

export async function writeAuditLog(params: {
  actor: AuditActorInput;
  action: string;
  entityType: string;
  entityId: string;
  campaignId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    const { actorId, actorType, actorName } = resolveAuditActor(params.actor);
    await prisma.auditLog.create({
      data: {
        actorId,
        actorType,
        actorName,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        campaignId: params.campaignId ?? null,
        // Genuinely omitted (not even a JSON null) when there's no
        // before/after state to record — e.g. a CREATED action has no
        // "before", so that column should read SQL NULL, not the JSON
        // literal `null`.
        ...(params.before !== undefined ? { beforeJson: params.before as Prisma.InputJsonValue } : {}),
        ...(params.after !== undefined ? { afterJson: params.after as Prisma.InputJsonValue } : {}),
      },
    });
  } catch (err) {
    console.error("[audit] failed to write audit log", params.action, params.entityType, params.entityId, err);
  }
}
