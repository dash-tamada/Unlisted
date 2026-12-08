import { prisma } from "./prisma";
import { recordAnalyticsEventSafe } from "./analytics";
import { ANALYTICS_EVENT_TYPES } from "./analytics-events";
import { writeAuditLog } from "./audit";

/**
 * Core ticket-phase state machine and inventory logic — shared by every
 * admin, public-listing, and reservation route so there's exactly one
 * place that decides "is this phase active" and "can this many tickets be
 * held", instead of that logic drifting across routes over time.
 *
 * Inventory model: TicketPhase.soldCount means "committed inventory" —
 * both confirmed-paid tickets AND currently-HELD reservations count
 * against it the moment a hold is created, not just at payment success.
 * That's what lets holdInventory() below use the same atomic
 * conditional-updateMany pattern this codebase already relies on
 * elsewhere (see the QR check-in route) to guarantee no two concurrent
 * buyers can ever oversell the same phase — the increment and the
 * capacity check happen in one guarded UPDATE, not a read-then-write pair
 * that could race. A HELD reservation that expires without becoming a
 * paid Order gets its quantity decremented back out by
 * releaseExpiredReservations() below, so abandoned holds don't
 * permanently eat into inventory. Group ticket purchases are just a
 * `quantity = package.personCount` hold against the SAME phase — there is
 * no separate inventory pool for group packages, per spec.
 *
 * There's no background worker/cron in this app, so expiry and
 * UPCOMING->ACTIVE/ACTIVE->SOLD_OUT/auto-advance transitions are all
 * resolved lazily: syncTicketType() below is called at the top of every
 * route that reads or holds phase data, so state is always at most "as
 * stale as the last request" rather than needing a scheduled job.
 */

const DEFAULT_HOLD_MINUTES = 15;

export type PhaseStatus = "UPCOMING" | "ACTIVE" | "SOLD_OUT" | "COMPLETED" | "DISABLED";

/** Releases every expired HELD reservation for a ticket type's phases back
 *  into available inventory. Each reservation is resolved independently
 *  (its own transaction) so one row's expiry can never block another's.
 *
 *  If an expiring reservation is already linked to an Order that never
 *  reached PAID (the customer opened Razorpay Checkout, or didn't even get
 *  that far, then walked away), that Order is flipped PENDING/
 *  PAYMENT_INITIATED -> EXPIRED here and a CHECKOUT_EXPIRED analytics event
 *  is recorded — this is what makes "abandoned/expired" a real, accurate
 *  bucket (spec section 15) instead of those orders sitting unresolved
 *  forever. A concurrent finalizePaidOrder() call always wins any race here:
 *  the reservation-status guard below only proceeds if the reservation is
 *  still HELD, and finalizePaidOrder() is the only other place that ever
 *  moves it off HELD (to CONSUMED). */
export async function releaseExpiredReservations(ticketTypeId: string): Promise<void> {
  const now = new Date();
  const expired = await prisma.ticketInventoryReservation.findMany({
    where: { status: "HELD", expiresAt: { lt: now }, ticketPhase: { ticketTypeId } },
    select: {
      id: true,
      ticketPhaseId: true,
      quantity: true,
      sessionId: true,
      orderId: true,
      ticketPhase: { select: { ticketType: { select: { campaignId: true } } } },
    },
  });

  for (const reservation of expired) {
    let orderExpired = false;

    await prisma.$transaction(async (tx) => {
      // Guard against a concurrent request already having released/consumed
      // this same reservation between the findMany above and here.
      const released = await tx.ticketInventoryReservation.updateMany({
        where: { id: reservation.id, status: "HELD" },
        data: { status: "EXPIRED" },
      });
      if (released.count === 0) return;

      await tx.ticketPhase.updateMany({
        where: { id: reservation.ticketPhaseId, soldCount: { gte: reservation.quantity } },
        data: { soldCount: { decrement: reservation.quantity } },
      });

      if (reservation.orderId) {
        const flipped = await tx.order.updateMany({
          where: { id: reservation.orderId, status: { in: ["PENDING", "PAYMENT_INITIATED"] } },
          data: { status: "EXPIRED" },
        });
        orderExpired = flipped.count > 0;
      }
    });

    if (orderExpired && reservation.orderId) {
      // The abandoned order may have been holding a coupon redemption too —
      // release it alongside the ticket inventory, for the same reason: an
      // abandoned checkout must not permanently consume one of a limited
      // coupon's uses. Imported lazily to keep this module free of a static
      // dependency on lib/coupons.ts, which imports back into the pricing
      // stack that already imports this file.
      const { releaseCouponClaim } = await import("./coupons");
      await releaseCouponClaim(reservation.orderId, "HOLD_EXPIRED");

      await recordAnalyticsEventSafe({
        campaignId: reservation.ticketPhase.ticketType.campaignId,
        eventType: ANALYTICS_EVENT_TYPES.CHECKOUT_EXPIRED,
        sessionId: reservation.sessionId,
        orderId: reservation.orderId,
        ticketPhaseId: reservation.ticketPhaseId,
      });
    }
  }
}

/** Advances phase statuses for one ticket type: ACTIVE -> COMPLETED once
 *  scheduledEndAt passes (carrying any unsold allocation forward into the
 *  next phase), UPCOMING -> ACTIVE once scheduledStartAt arrives
 *  (only when no other phase in this type is currently ACTIVE), and
 *  ACTIVE -> SOLD_OUT once soldCount reaches allocation — auto-advancing
 *  the next sequential phase immediately when the just-sold-out phase has
 *  autoAdvanceEnabled on. Every transition uses a conditional updateMany
 *  guarded by the expected prior status, so two concurrent requests
 *  resolving the same phase at once can't double-advance it. */
export async function syncTicketType(ticketTypeId: string): Promise<void> {
  await releaseExpiredReservations(ticketTypeId);

  const now = new Date();
  const phases = await prisma.ticketPhase.findMany({
    where: { ticketTypeId },
    orderBy: { sequence: "asc" },
  });
  // Only needed for the (rare) auto-advance audit event below — resolved
  // lazily so the common case (no sellout happening on this call) doesn't
  // pay for an extra query.
  let campaignIdForAudit: string | null | undefined;

  for (const phase of phases) {
    if (phase.status === "ACTIVE" && phase.scheduledEndAt <= now) {
      // Unsold stock rolls forward. Phases are slices of one ticket type's
      // real capacity, not separate pools — if Early Bird was allocated 100
      // and only sold 60, those 40 seats physically still exist, and letting
      // the window close on them would quietly retire 40 sellable seats. So
      // whatever is left over is added to the next phase's allocation.
      //
      // The guarded ACTIVE -> COMPLETED updateMany is the serialization
      // point: only one concurrent caller can win it, so the carry-over
      // inside that same branch runs exactly once no matter how many
      // requests resolve this phase at the same moment. soldCount is re-read
      // AFTER the flip rather than taken from the snapshot above, because
      // until the status changes holdInventory() can still be selling
      // against this phase — reading it first would carry over seats that
      // were sold in the meantime.
      let carried: { toId: string; toName: string; quantity: number; from: number; to: number } | null = null;

      await prisma.$transaction(async (tx) => {
        const completed = await tx.ticketPhase.updateMany({
          where: { id: phase.id, status: "ACTIVE" },
          data: { status: "COMPLETED" },
        });
        if (completed.count === 0) return;

        const settled = await tx.ticketPhase.findUnique({
          where: { id: phase.id },
          select: { allocation: true, soldCount: true },
        });
        const leftover = settled ? Math.max(0, settled.allocation - settled.soldCount) : 0;
        if (leftover === 0) return;

        // Only a phase that still has selling left to do is a valid target.
        // DISABLED means an admin switched it off deliberately; COMPLETED /
        // SOLD_OUT have nothing left to sell into. An already-ACTIVE next
        // phase (overlapping windows) is a fine target — the seats just
        // become available immediately.
        const next = phases.find((p) => p.sequence === phase.sequence + 1);
        if (!next || (next.status !== "UPCOMING" && next.status !== "ACTIVE")) return;

        await tx.ticketPhase.update({
          where: { id: next.id },
          data: { allocation: { increment: leftover } },
        });
        // Keep the in-memory snapshot honest so the rest of this same loop
        // (the sold-out check below, and the UPCOMING -> ACTIVE rule) sees
        // the new number rather than the pre-carry one.
        carried = {
          toId: next.id,
          toName: next.name,
          quantity: leftover,
          from: next.allocation,
          to: next.allocation + leftover,
        };
        next.allocation += leftover;
      });

      // Marking the local copy COMPLETED lets the next phase activate on
      // this same pass — the UPCOMING -> ACTIVE rule below tests "is any
      // other phase ACTIVE" against this snapshot, and a stale ACTIVE here
      // would hold the next phase back until some later request.
      phase.status = "COMPLETED";

      if (carried) {
        const move = carried as { toId: string; toName: string; quantity: number; from: number; to: number };
        if (campaignIdForAudit === undefined) {
          const ticketType = await prisma.ticketType.findUnique({ where: { id: ticketTypeId }, select: { campaignId: true } });
          campaignIdForAudit = ticketType?.campaignId ?? null;
        }
        // actor: null -> SYSTEM. Nobody clicked anything; the phase's own
        // end time is what triggered this.
        await writeAuditLog({
          actor: null,
          action: "TICKET_PHASE_UNSOLD_CARRIED_OVER",
          entityType: "TicketPhase",
          entityId: move.toId,
          campaignId: campaignIdForAudit,
          before: { name: move.toName, allocation: move.from },
          after: {
            name: move.toName,
            allocation: move.to,
            carriedOver: move.quantity,
            carriedFromPhaseId: phase.id,
            carriedFromPhaseName: phase.name,
          },
        });
      }
      continue;
    }

    if (phase.status === "ACTIVE" && phase.soldCount >= phase.allocation) {
      const flipped = await prisma.ticketPhase.updateMany({
        where: { id: phase.id, status: "ACTIVE" },
        data: { status: "SOLD_OUT" },
      });
      if (flipped.count > 0 && phase.autoAdvanceEnabled) {
        // Only an UPCOMING phase is a valid auto-advance target — a
        // DISABLED phase stays disabled (an admin turned it off on
        // purpose) and a SOLD_OUT/COMPLETED one has nothing left to sell.
        const next = phases.find((p) => p.sequence === phase.sequence + 1);
        if (next && next.status === "UPCOMING") {
          const activated = await prisma.ticketPhase.updateMany({
            where: { id: next.id, status: "UPCOMING" },
            data: { status: "ACTIVE", activatedAt: now },
          });
          if (activated.count > 0) {
            if (campaignIdForAudit === undefined) {
              const ticketType = await prisma.ticketType.findUnique({ where: { id: ticketTypeId }, select: { campaignId: true } });
              campaignIdForAudit = ticketType?.campaignId ?? null;
            }
            // actor: null -> SYSTEM, since nobody clicked a button here —
            // the previous phase selling out is what triggered this.
            await writeAuditLog({
              actor: null,
              action: "TICKET_PHASE_AUTO_ACTIVATED",
              entityType: "TicketPhase",
              entityId: next.id,
              campaignId: campaignIdForAudit,
              before: { status: "UPCOMING" },
              after: { status: "ACTIVE", triggeredBySoldOutPhaseId: phase.id },
            });
          }
        }
      }
      continue;
    }

    if (phase.status === "UPCOMING" && phase.scheduledStartAt <= now) {
      const anotherActive = phases.some((p) => p.id !== phase.id && p.status === "ACTIVE");
      if (!anotherActive) {
        await prisma.ticketPhase.updateMany({
          where: { id: phase.id, status: "UPCOMING" },
          data: { status: "ACTIVE", activatedAt: now },
        });
      }
      continue;
    }

    // A cancellation (lib/refunds.ts#cancelOrder) can free up soldCount on a
    // phase that had previously sold out — spec: cancelled inventory must
    // become available again, not stay permanently SOLD_OUT. Only reactivate
    // when doing so can't create two simultaneously-ACTIVE phases (the same
    // "no other phase is ACTIVE" guard used for UPCOMING->ACTIVE above) —
    // e.g. a phase that already auto-advanced to a later, currently-ACTIVE
    // phase stays SOLD_OUT rather than reopening alongside it, which would
    // make "which phase's price applies" ambiguous at checkout. This is the
    // conservative case; the common case (one phase per ticket type, or the
    // still-current phase selling out) reactivates immediately.
    if (phase.status === "SOLD_OUT" && phase.scheduledEndAt > now && phase.soldCount < phase.allocation) {
      const anotherActive = phases.some((p) => p.id !== phase.id && p.status === "ACTIVE");
      if (!anotherActive) {
        await prisma.ticketPhase.updateMany({
          where: { id: phase.id, status: "SOLD_OUT" },
          data: { status: "ACTIVE" },
        });
      }
    }
  }
}

// R2-13: syncTicketType() runs its release/transition queries on every call
// regardless of whether anything is actually due — fine for a checkout path
// that needs guaranteed-fresh state (holdInventory, coupon pricing), but the
// public ticket-listing page calls this once per active ticket type on
// EVERY anonymous page view, so those queries scale with page traffic, not
// with how often a phase or hold actually expires. This throttles the
// non-critical read path to at most once per `windowMs` per ticket type —
// per-instance only (a plain Map, not shared across serverless instances),
// which is intentional: the worst case is a slightly-more-frequent sync
// right after a cold start, never stale data past the window, and never a
// correctness issue since anything that actually moves money
// (holdInventory) always calls the untouched, unthrottled syncTicketType()
// directly.
const lastSyncedAt = new Map<string, number>();

export async function syncTicketTypeThrottled(ticketTypeId: string, windowMs = 5000): Promise<void> {
  const last = lastSyncedAt.get(ticketTypeId);
  const now = Date.now();
  if (last !== undefined && now - last < windowMs) return;
  lastSyncedAt.set(ticketTypeId, now);
  await syncTicketType(ticketTypeId);
}

export function remainingAllocation(phase: { allocation: number; soldCount: number }): number {
  return Math.max(0, phase.allocation - phase.soldCount);
}

/** BUGFIX 2026-09-15: Whether a campaign currently has, or will soon have,
 *  real bookable ticket inventory — at least one active TicketType with an
 *  ACTIVE or UPCOMING phase. Statuses are synced first (same throttled
 *  pattern as every other public read in this file) so a phase that just
 *  started/ended is never misreported.
 *
 *  This is now the source of truth the public event-details page's CTA and
 *  the /event/register gate both defer to for a ticketed event. Previously
 *  both of those gated on `campaign.eventRegistrationEnabled` alone — a
 *  flag that defaults to false, has no admin UI to turn on (see the dead
 *  reference to it in CampaignWizard.tsx), and per its own schema comment
 *  is meant for the separate free-RSVP "Event Registration" add-on, not
 *  native paid ticketing. That mismatch is what made every event with a
 *  correctly-configured, ACTIVE ticket type still show "Opening soon" on
 *  the storefront instead of "Book tickets". */
export async function hasBookableTicketing(campaignId: string): Promise<boolean> {
  const ticketTypes = await prisma.ticketType.findMany({
    where: { campaignId, active: true },
    select: { id: true },
  });
  if (ticketTypes.length === 0) return false;

  for (const type of ticketTypes) {
    await syncTicketTypeThrottled(type.id);
  }

  const count = await prisma.ticketPhase.count({
    where: { ticketType: { campaignId, active: true }, status: { in: ["ACTIVE", "UPCOMING"] } },
  });
  return count > 0;
}

/** Real-inventory-only urgency labels for the public ticket-selection
 *  screen (spec: "Do NOT use fake urgency") — every label here is derived
 *  directly from `remaining`/`allocation`, never a timer or arbitrary
 *  claim. Absolute-count and ratio thresholds are both checked so a
 *  100,000-allocation phase at 24% remaining (24,000 tickets) doesn't get
 *  flagged "selling fast" just because of the percentage. */
export function urgencyLabel(phase: { status: string; allocation: number; soldCount: number }): string | null {
  if (phase.status === "SOLD_OUT") return "Sold Out";
  if (phase.status === "UPCOMING") return "Starts Soon";
  if (phase.status !== "ACTIVE") return null;

  const remaining = remainingAllocation(phase);
  const ratio = phase.allocation > 0 ? remaining / phase.allocation : 0;
  if (remaining <= 10) return "Few Tickets Left";
  if (remaining <= 50 && ratio <= 0.25) return "Selling Fast";
  return null;
}

// R2-06: absolute fallback cap applied when a phase's own maxPerOrder is
// unset — well above any legitimate single order, but enough to stop one
// anonymous request from claiming an entire large allocation.
const UNCONFIGURED_MAX_PER_ORDER = 20;

export type HoldResult =
  | { ok: true; reservationId: string; expiresAt: Date }
  | { ok: false; reason: "PHASE_NOT_ACTIVE" | "INSUFFICIENT_INVENTORY" | "EXCEEDS_MAX_PER_ORDER" };

/** Atomically holds `quantity` tickets against a phase — the single
 *  choke point every checkout path (single tickets and group packages
 *  alike) must go through so overselling is structurally impossible, not
 *  just discouraged. `quantity` is the group package's personCount for a
 *  group purchase, or the ticket count for a normal purchase — either way
 *  it comes out of the same phase pool. */
export async function holdInventory(params: {
  ticketPhaseId: string;
  groupTicketPackageId?: string | null;
  quantity: number;
  sessionId: string;
  holdMinutes?: number;
}): Promise<HoldResult> {
  const phase = await prisma.ticketPhase.findUnique({ where: { id: params.ticketPhaseId } });
  if (!phase) return { ok: false, reason: "PHASE_NOT_ACTIVE" };

  await syncTicketType(phase.ticketTypeId);

  const fresh = await prisma.ticketPhase.findUnique({ where: { id: params.ticketPhaseId } });
  if (!fresh || fresh.status !== "ACTIVE") return { ok: false, reason: "PHASE_NOT_ACTIVE" };
  // R2-06: maxPerOrder is nullable — without a fallback ceiling, a phase
  // that never set one lets a single anonymous request hold the entire
  // remaining allocation in one shot.
  const effectiveMax = fresh.maxPerOrder ?? UNCONFIGURED_MAX_PER_ORDER;
  if (params.quantity > effectiveMax) return { ok: false, reason: "EXCEEDS_MAX_PER_ORDER" };

  // The atomic guard: only succeeds if soldCount is still low enough that
  // adding `quantity` won't exceed `allocation` — re-evaluated against the
  // live row by Postgres at UPDATE time, not the `fresh` value read a
  // moment ago, so a concurrent hold landing in between is still caught.
  const claimed = await prisma.ticketPhase.updateMany({
    where: { id: params.ticketPhaseId, status: "ACTIVE", soldCount: { lte: fresh.allocation - params.quantity } },
    data: { soldCount: { increment: params.quantity } },
  });
  if (claimed.count === 0) return { ok: false, reason: "INSUFFICIENT_INVENTORY" };

  const expiresAt = new Date(Date.now() + (params.holdMinutes ?? DEFAULT_HOLD_MINUTES) * 60_000);
  const reservation = await prisma.ticketInventoryReservation.create({
    data: {
      ticketPhaseId: params.ticketPhaseId,
      groupTicketPackageId: params.groupTicketPackageId ?? null,
      sessionId: params.sessionId,
      quantity: params.quantity,
      status: "HELD",
      expiresAt,
    },
  });

  return { ok: true, reservationId: reservation.id, expiresAt };
}

/** Explicit release — the customer backs out of checkout before paying or
 *  before the hold naturally expires. Idempotent: releasing an
 *  already-released/expired/consumed reservation is a no-op, not an
 *  error, so a double-click or retry can't double-release inventory. */
export async function releaseReservation(reservationId: string): Promise<void> {
  const reservation = await prisma.ticketInventoryReservation.findUnique({ where: { id: reservationId } });
  if (!reservation) return;

  await prisma.$transaction(async (tx) => {
    const released = await tx.ticketInventoryReservation.updateMany({
      where: { id: reservationId, status: "HELD" },
      data: { status: "RELEASED" },
    });
    if (released.count === 0) return;

    await tx.ticketPhase.updateMany({
      where: { id: reservation.ticketPhaseId, soldCount: { gte: reservation.quantity } },
      data: { soldCount: { decrement: reservation.quantity } },
    });
  });
}
