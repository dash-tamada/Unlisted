/**
 * Spin-the-wheel outcome selection.
 *
 * This replaced the older relative-odds model (`weight: 5` meant "5x as
 * likely as weight 1"), which organisers consistently mis-set because it
 * asked them to reason in probabilities rather than in the thing they
 * actually care about: how often a prize goes out. A slice now carries a
 * plain rate instead —
 *
 *   spinsPerWin: 50   ->  exactly one of every 50 spins wins this slice
 *   spinsPerWin unset ->  this slice is in the plain random pool
 *
 * — and the picker below is what holds the wheel to that rate. Segments
 * saved before the change still have a `weight` key in Campaign.wheelSegments;
 * it is ignored, which leaves those wheels behaving as an even random draw
 * (what an all-weights-equal wheel already was).
 */

export type WheelSegmentData = {
  label: string;

  /** "One win in every N spins" for this slice. Undefined/0 = no quota, so
   *  the slice sits in the random pool instead. */
  spinsPerWin?: number;

  /** Legacy relative-odds value from before spinsPerWin existed. Read by
   *  nothing — declared only so older stored segments still type-check. */
  weight?: number;

  /** Optional hard ceiling on total winners for this slice across the whole
   *  campaign — e.g. only 3 people should ever win the hamper no matter how
   *  long the campaign runs. Undefined/0 = unlimited. Outranks the quota:
   *  once the ceiling is hit the slice stops being awarded entirely. */
  maxWinners?: number;

  /** The prize is handed over in person, so winning it issues a RewardClaim
   *  (unique code + QR) the participant shows at the gift counter. */
  requiresClaim?: boolean;
};

/** What the picker needs to know about the campaign's history so far. Both
 *  values count only SUBMITTED attempts, and neither includes the spin
 *  currently being decided. */
export type SpinHistory = {
  /** Total spins already recorded for this campaign. */
  spinsSoFar: number;
  /** Reward label -> how many times it has already been won. */
  winCounts: Map<string, number>;
};

type Rng = () => number;

/** A slice's quota as a usable positive integer, or 0 when it has none. */
export function quotaOf(segment: WheelSegmentData | undefined): number {
  const n = segment?.spinsPerWin;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 1) return 0;
  return Math.floor(n);
}

/** Segment indices that haven't hit their maxWinners ceiling yet. Falls back
 *  to every segment if the ceilings have somehow excluded all of them (every
 *  slice capped and every cap reached) so a spin never has zero possible
 *  outcomes. */
export function eligibleSegmentIndices(segments: WheelSegmentData[], winCounts: Map<string, number>): number[] {
  const eligible = segments
    .map((_, i) => i)
    .filter((i) => {
      const seg = segments[i];
      if (!seg.maxWinners || seg.maxWinners <= 0) return true;
      const won = winCounts.get(seg.label) || 0;
      return won < seg.maxWinners;
    });
  return eligible.length > 0 ? eligible : segments.map((_, i) => i);
}

function shuffled(indices: number[], random: Rng): number[] {
  const out = indices.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickOneOf(indices: number[], random: Rng): number {
  return indices[Math.floor(random() * indices.length)];
}

/**
 * Decides which slice this spin lands on. Always returns an index into the
 * original `segments` array (never the filtered list), since the wheel's
 * visual slice positions are fixed and the caller needs the real index to
 * compute the correct rotation.
 *
 * Resolution order, on every spin:
 *
 *  1. Drop any slice that has hit its maxWinners ceiling.
 *  2. Overdue quotas win first. A slice with spinsPerWin = N is owed
 *     floor(spinsSoFar / N) wins by now; if it has fewer than that (because
 *     two quotas came due on the same spin and only one could be awarded),
 *     it is paid back immediately, largest debt first. This is what stops
 *     colliding quotas from silently losing a cycle.
 *  3. Otherwise each quota slice that hasn't yet won inside its current
 *     block of N spins gets a 1/remaining chance, where `remaining` counts
 *     this spin. That spreads the win randomly across the block rather than
 *     always landing on the same position in it, while still guaranteeing
 *     it fires by the block's last spin (remaining = 1 -> certainty).
 *  4. Nothing due: pick uniformly at random among the slices with no quota
 *     — the organiser left those blank precisely to say "fill the gaps with
 *     these".
 *  5. If every slice has a quota and none came due, award whichever is
 *     running furthest behind its own rate, which works out as sharing the
 *     spare spins evenly. Something has to be awarded on every spin, so this
 *     configuration always over-delivers — the Wheel Setup step warns about
 *     it and asks for one slice with no rate to absorb the gaps.
 */
export function pickSegmentIndex(
  segments: WheelSegmentData[],
  history: SpinHistory,
  random: Rng = Math.random
): number {
  if (segments.length === 0) return 0;

  const { spinsSoFar, winCounts } = history;
  const eligible = eligibleSegmentIndices(segments, winCounts);
  const quota = eligible.filter((i) => quotaOf(segments[i]) > 0);
  const free = eligible.filter((i) => quotaOf(segments[i]) === 0);

  const wonBy = (i: number) => winCounts.get(segments[i].label) || 0;

  // (2) Overdue — pay back the biggest debt first; a tighter quota (smaller
  // N) breaks ties, since it is the one that would fall behind fastest.
  let overdue: number[] = [];
  let bestDebt = 0;
  let bestQuota = Number.POSITIVE_INFINITY;
  for (const i of quota) {
    const n = quotaOf(segments[i]);
    const debt = Math.floor(spinsSoFar / n) - wonBy(i);
    if (debt <= 0) continue;
    if (debt > bestDebt || (debt === bestDebt && n < bestQuota)) {
      overdue = [i];
      bestDebt = debt;
      bestQuota = n;
    } else if (debt === bestDebt && n === bestQuota) {
      overdue.push(i);
    }
  }
  if (overdue.length > 0) return pickOneOf(overdue, random);

  // (3) Due inside the current block. Shuffled so two slices with the same
  // quota aren't permanently biased by their row order on the wheel.
  for (const i of shuffled(quota, random)) {
    const n = quotaOf(segments[i]);
    // Ahead of schedule (it already won inside this block) — skip.
    if (wonBy(i) > Math.floor(spinsSoFar / n)) continue;
    const remaining = n - (spinsSoFar % n); // includes this spin
    if (random() < 1 / remaining) return i;
  }

  // (4) The random pool.
  if (free.length > 0) return pickOneOf(free, random);

  // (5) Every slice is on a quota — hand the spare spin to whichever is
  // furthest behind its target rate.
  let laggards: number[] = [quota[0] ?? eligible[0]];
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const i of quota) {
    const score = (spinsSoFar + 1) / quotaOf(segments[i]) - wonBy(i);
    if (score > bestScore + 1e-9) {
      laggards = [i];
      bestScore = score;
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      laggards.push(i);
    }
  }
  return pickOneOf(laggards, random);
}
