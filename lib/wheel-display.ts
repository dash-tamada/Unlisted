import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SPIN_DURATION_MS } from "@/lib/wheel-rotation";

/** Server-only helpers for the Dual-Screen Spin Wheel's WheelDisplaySession
 *  state machine. Deliberately kept separate from lib/wheel-rotation.ts
 *  (pure, client-safe math) since everything here touches Prisma. */

// Spec section 20 — how long a CONNECTED session (customer scanned but
// hasn't finished registering) sits before it's treated as abandoned and
// released back to READY for the next customer.
export const DISPLAY_ABANDON_TIMEOUT_MS = 2 * 60 * 1000;

// Spec sections 15/16 — exactly how long the external screen holds the
// result before automatically returning to the QR code.
export const DISPLAY_RESULT_HOLD_MS = 5000;

export type WheelDisplayStatus = "READY" | "CONNECTED" | "SPINNING" | "RESULT";

export type DisplaySessionStateView =
  | { status: "READY"; joinToken: string }
  | { status: "CONNECTED"; participantFirstName: string | null }
  | { status: "SPINNING"; spinSegmentIndex: number; spinRewardWon: string; spinStartedAt: string; spinDurationMs: number }
  | {
      status: "RESULT";
      spinSegmentIndex: number;
      spinRewardWon: string;
      spinStartedAt: string;
      spinDurationMs: number;
      resultShownAt: string;
    };

/** A fresh, unguessable value for WheelDisplaySession.joinToken — see that
 *  field's schema comment. Not a security boundary on its own (the session
 *  id already is one), just what makes an old/cached QR image distinguishable
 *  from the one currently on screen. */
function generateJoinToken(): string {
  return randomUUID().replace(/-/g, "");
}

/**
 * Runs the exact same lazy state-machine transitions readDisplaySessionState()
 * advances on every poll — SPINNING -> RESULT, RESULT -> READY (rotating
 * joinToken), abandoned CONNECTED -> READY (rotating joinToken) — but also
 * from inside claimDisplaySession() below, so a customer's own connect
 * attempt can self-heal a stuck session even if nobody has the Display
 * Screen open polling it.
 *
 * Before this, a session that got left in SPINNING or RESULT (e.g. the
 * display tab was closed mid-spin during earlier testing) had no path back
 * to READY at all — readDisplaySessionState() is the only thing that ever
 * advances those two transitions, and if nothing is polling it, it never
 * runs. claimDisplaySession() used to only reclaim a stale *CONNECTED*
 * session, so a customer scanning a screen stuck in SPINNING/RESULT got an
 * indefinite, un-recoverable "currently in use" — this closes that gap.
 *
 * Returns the row as it stands after any transition (re-read fresh if one
 * happened), so callers never act on a stale in-memory copy.
 */
async function advanceDisplaySessionState<
  T extends {
    id: string;
    status: string;
    spinStartedAt: Date | null;
    spinDurationMs: number | null;
    resultShownAt: Date | null;
    connectedAt: Date | null;
    currentAttemptId: string | null;
  }
>(session: T): Promise<T> {
  const now = Date.now();
  let transitioned = false;

  if (session.status === "SPINNING" && session.spinStartedAt) {
    const duration = session.spinDurationMs ?? DEFAULT_SPIN_DURATION_MS;
    if (now - session.spinStartedAt.getTime() >= duration) {
      await prisma.wheelDisplaySession.updateMany({
        where: { id: session.id, status: "SPINNING" },
        data: { status: "RESULT", resultShownAt: new Date() },
      });
      transitioned = true;
    }
  } else if (session.status === "RESULT" && session.resultShownAt) {
    if (now - session.resultShownAt.getTime() >= DISPLAY_RESULT_HOLD_MS) {
      await prisma.wheelDisplaySession.updateMany({
        where: { id: session.id, status: "RESULT" },
        data: {
          status: "READY",
          joinToken: generateJoinToken(),
          currentAttemptId: null,
          connectedAt: null,
          spinSegmentIndex: null,
          spinRewardWon: null,
          spinStartedAt: null,
          spinDurationMs: null,
          resultShownAt: null,
        },
      });
      transitioned = true;
    }
  } else if (session.status === "CONNECTED" && session.connectedAt && !session.currentAttemptId) {
    if (now - session.connectedAt.getTime() >= DISPLAY_ABANDON_TIMEOUT_MS) {
      await prisma.wheelDisplaySession.updateMany({
        where: { id: session.id, status: "CONNECTED", currentAttemptId: null },
        data: { status: "READY", joinToken: generateJoinToken(), connectedAt: null },
      });
      transitioned = true;
    }
  }

  if (!transitioned) return session;
  const fresh = await prisma.wheelDisplaySession.findUnique({ where: { id: session.id } });
  return (fresh as T | null) ?? session;
}

export type ClaimDisplaySessionResult =
  | { ok: true }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "EXPIRED_QR" }
  | { ok: false; reason: "BUSY" };

/**
 * Atomically claims a READY WheelDisplaySession for a customer who just
 * scanned its QR — the spec section 18/19 "one active participant per
 * display, no takeover" guarantee, enforced with the same
 * conditional-updateMany idiom used everywhere else in this codebase for
 * exactly-once transitions (never a read-then-write race).
 *
 * `token` must match the session's *current* joinToken — the value encoded
 * in whatever QR image is actually on screen right now. A mismatch means
 * the scanner has an old/cached/screenshotted QR from an earlier cycle, not
 * a real conflict with someone using the live one, so it's reported as its
 * own EXPIRED_QR reason rather than lumped in with genuine BUSY.
 *
 * Also opportunistically reclaims a CONNECTED session that's gone stale (a
 * previous customer scanned but abandoned the details/OTP form), and first
 * self-heals a session stuck in SPINNING/RESULT with nobody polling it —
 * see advanceDisplaySessionState() above.
 */
export async function claimDisplaySession(sessionId: string, campaignId: string, token: string): Promise<ClaimDisplaySessionResult> {
  const existing = await prisma.wheelDisplaySession.findUnique({ where: { id: sessionId } });
  if (!existing || existing.campaignId !== campaignId) return { ok: false, reason: "NOT_FOUND" };

  const session = await advanceDisplaySessionState(existing);
  if (session.joinToken !== token) return { ok: false, reason: "EXPIRED_QR" };

  const now = new Date();

  const claimedFresh = await prisma.wheelDisplaySession.updateMany({
    where: { id: sessionId, campaignId, status: "READY", joinToken: token },
    data: { status: "CONNECTED", connectedAt: now, currentAttemptId: null },
  });
  if (claimedFresh.count > 0) return { ok: true };

  const staleCutoff = new Date(now.getTime() - DISPLAY_ABANDON_TIMEOUT_MS);
  const claimedStale = await prisma.wheelDisplaySession.updateMany({
    where: { id: sessionId, campaignId, status: "CONNECTED", joinToken: token, connectedAt: { lt: staleCutoff } },
    data: { status: "CONNECTED", connectedAt: now, currentAttemptId: null },
  });
  return claimedStale.count > 0 ? { ok: true } : { ok: false, reason: "BUSY" };
}

/**
 * Links a just-completed registration to the display session it started
 * from — called from inside the register route's own participant/attempt
 * transaction. Only succeeds if the session is still CONNECTED for this
 * campaign (it may have expired or been reclaimed by someone else in the
 * time the customer spent on the details/OTP form); if it fails, the
 * caller proceeds with a normal registration anyway rather than failing
 * the request — see app/api/public/campaigns/[code]/register/route.ts's
 * own comment (spec section 39: never block a real registration because
 * display sync isn't available).
 */
export async function attachAttemptToDisplaySession(
  tx: Prisma.TransactionClient,
  sessionId: string,
  campaignId: string,
  attemptId: string
): Promise<boolean> {
  const claimed = await tx.wheelDisplaySession.updateMany({
    where: { id: sessionId, campaignId, status: "CONNECTED" },
    data: { currentAttemptId: attemptId },
  });
  return claimed.count > 0;
}

/**
 * Writes the one authoritative spin result onto a display session — called
 * from inside the EXISTING spin route's own transaction, right after it
 * decides the outcome, so there is structurally only ever one write for one
 * spin (spec sections 10/32: never a second, independently-decided result).
 * A no-op if the attempt has no linked display session.
 */
export async function recordDisplaySpinResult(
  tx: Prisma.TransactionClient,
  displaySessionId: string | null,
  segmentIndex: number,
  rewardWon: string,
  spinDurationMs: number = DEFAULT_SPIN_DURATION_MS
): Promise<void> {
  if (!displaySessionId) return;
  await tx.wheelDisplaySession.updateMany({
    where: { id: displaySessionId, status: "CONNECTED" },
    data: {
      status: "SPINNING",
      spinSegmentIndex: segmentIndex,
      spinRewardWon: rewardWon,
      spinStartedAt: new Date(),
      spinDurationMs,
      resultShownAt: null,
    },
  });
}

/**
 * Reads a display session's current state for the polling Display Screen
 * page, lazily advancing the state machine exactly the way
 * lib/ticket-phases.ts#syncTicketType() already advances ticket phases —
 * "on the next read that touches it," no cron needed:
 *   SPINNING -> RESULT   once now >= spinStartedAt + spinDurationMs
 *   RESULT   -> READY    once now >= resultShownAt + DISPLAY_RESULT_HOLD_MS
 *   CONNECTED (no attempt yet) -> READY once now >= connectedAt + DISPLAY_ABANDON_TIMEOUT_MS
 *
 * Each transition is its own conditional updateMany, so concurrent pollers
 * can never double-transition or disagree — only one write ever actually
 * matches, and every poller (winner or not) re-reads the row fresh
 * afterward before building its response, so nobody ever reports a
 * timestamp that isn't really in the database.
 *
 * Returns null if the session doesn't exist or belongs to a different
 * campaign. Never includes the customer's phone number or form data (spec
 * section 8) — only a first name, once a real attempt is connected.
 */
export async function readDisplaySessionState(sessionId: string, campaignId: string): Promise<DisplaySessionStateView | null> {
  const existing = await prisma.wheelDisplaySession.findUnique({ where: { id: sessionId } });
  if (!existing || existing.campaignId !== campaignId) return null;

  const session = await advanceDisplaySessionState(existing);

  switch (session.status) {
    case "CONNECTED": {
      let participantFirstName: string | null = null;
      if (session.currentAttemptId) {
        const attempt = await prisma.attempt.findUnique({
          where: { id: session.currentAttemptId },
          include: { participant: { select: { fullName: true } } },
        });
        participantFirstName = attempt?.participant.fullName?.trim().split(/\s+/)[0] || null;
      }
      return { status: "CONNECTED", participantFirstName };
    }
    case "SPINNING":
      return {
        status: "SPINNING",
        spinSegmentIndex: session.spinSegmentIndex ?? 0,
        spinRewardWon: session.spinRewardWon ?? "",
        spinStartedAt: (session.spinStartedAt ?? new Date()).toISOString(),
        spinDurationMs: session.spinDurationMs ?? DEFAULT_SPIN_DURATION_MS,
      };
    case "RESULT":
      return {
        status: "RESULT",
        spinSegmentIndex: session.spinSegmentIndex ?? 0,
        spinRewardWon: session.spinRewardWon ?? "",
        spinStartedAt: (session.spinStartedAt ?? new Date()).toISOString(),
        spinDurationMs: session.spinDurationMs ?? DEFAULT_SPIN_DURATION_MS,
        resultShownAt: (session.resultShownAt ?? new Date()).toISOString(),
      };
    case "READY":
    default:
      return { status: "READY", joinToken: session.joinToken };
  }
}

/** Public URL a QR code / "Copy Display Link" encodes — the customer's own
 *  scan target. Uses the campaign's public `code`, not its internal id,
 *  matching every other public campaign URL in this app. Always includes the
 *  session's *current* joinToken (see that field's schema comment) — a QR
 *  image generated for an earlier token becomes unscannable once the token
 *  rotates, rather than silently reconnecting to whatever's live now. */
export function wheelDisplayJoinUrl(campaignCode: string, sessionId: string, joinToken: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${campaignCode}?display=${sessionId}&token=${encodeURIComponent(joinToken)}`;
}

/** URL for the external screen itself (opened by staff on the TV/LED). */
export function wheelDisplayScreenUrl(campaignCode: string, sessionId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${campaignCode}/wheel-display/${sessionId}`;
}
