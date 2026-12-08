/**
 * Pure, client-safe wheel-rotation math — no imports, so it's safe to pull
 * into any "use client" component without pulling in Prisma/next-headers
 * and poisoning the client bundle (same reason lib/permissions-constants.ts
 * is split out of lib/permissions.ts).
 *
 * Shared between app/campaign/[code]/spin/page.tsx (the customer's own
 * phone) and app/campaign/[code]/wheel-display/[sessionId]/page.tsx (the
 * external screen) specifically so the two pages can never independently
 * drift on "which physical angle does segment N sit at" — both call the
 * exact same function with the exact same server-broadcast segmentIndex.
 */

// How many full rotations the wheel makes before settling — purely
// cosmetic, matches the wheel's pre-existing single-screen spin feel.
export const WHEEL_FULL_TURNS = 6;

// Default spin animation duration in ms. Also the fallback used if an older
// WheelDisplaySession row somehow lacks spinDurationMs — every row written
// by the current spin route always sets it explicitly.
export const DEFAULT_SPIN_DURATION_MS = 4800;

/**
 * Given the wheel's current on-screen rotation, the winning segment's
 * index, and how many equal segments the wheel is divided into, returns
 * the new rotation (in degrees) that lands that segment's center under the
 * fixed top pointer, plus a few extra full turns so it still looks like a
 * real spin rather than a snap.
 */
export function computeSpinTargetRotation(
  currentRotation: number,
  segmentIndex: number,
  totalSegments: number,
  fullTurns: number = WHEEL_FULL_TURNS
): number {
  if (totalSegments <= 0) return currentRotation;
  const sliceAngle = 360 / totalSegments;
  const segmentCenter = segmentIndex * sliceAngle + sliceAngle / 2;
  // The pointer is fixed at the top (0deg). Rotating the wheel clockwise by
  // R degrees brings whatever was at angle (360 - R) mod 360 under the
  // pointer, so to land segmentCenter under the pointer we rotate by
  // (360 - segmentCenter), plus extra full turns for a proper spin.
  return currentRotation + fullTurns * 360 + (360 - segmentCenter);
}
