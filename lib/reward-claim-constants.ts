/**
 * Pure, client-safe constants for counter-collected wheel prizes — no
 * imports, so the result page can pull these in without dragging Prisma
 * into the client bundle (same split as lib/permissions-constants.ts and
 * lib/wheel-rotation.ts).
 */

/**
 * How long the participant's result sits on screen on its own before the
 * collection code appears underneath it. The reveal is the reward for
 * spinning; showing a QR in the same breath buries it, and at a live event
 * it also gives the person a moment to look up and celebrate before they
 * start hunting for the counter.
 */
export const REWARD_CLAIM_REVEAL_DELAY_MS = 5000;

/** "ISSUED" — code handed out, prize not collected yet.
 *  "REDEEMED" — a staff member has handed the prize over. */
export type RewardClaimStatus = "ISSUED" | "REDEEMED";
