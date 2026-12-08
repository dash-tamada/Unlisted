/**
 * Client-side color-region detection for the admin "upload a custom layout"
 * feature — turns a flat-colored venue diagram into a set of TICKET_ZONE
 * candidates the admin then maps to ticket types with the existing
 * Properties panel in the Seating Layout editor.
 *
 * Runs entirely in the browser via <canvas> pixel data — no server round
 * trip, no new dependency, the image never leaves the admin's machine. This
 * is connected-component labelling (flood fill) grouped by color
 * similarity, NOT a general computer-vision model, and it's upfront about
 * the two ways that fails: two zones of the SAME color that touch merge
 * into one region (nudge them apart in the source image, or split the
 * result after upload), and photographs or gradient-shaded renders won't
 * segment cleanly the way a flat diagram does. Both are called out in the
 * upload UI's helper text rather than silently mis-detected.
 *
 * Each region's actual pixel boundary is traced into a polygon (Moore-
 * neighbor tracing, then Douglas-Peucker simplified) rather than just using
 * its bounding box — a bounding box works for a rectangular block, but for
 * a curved/wedge-shaped zone (a stadium's radial stands, an arena's curved
 * sections) the box massively overlaps its neighbors' boxes. The traced
 * polygon is what actually matches the source image's shape.
 */

export type Point = { x: number; y: number };

export type DetectedZone = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Normalized 0..1 within the zone's own bounding box (x/y/width/height
   *  above) — same convention as LayoutElement.points in lib/layout-shapes.ts.
   *  Null when the region was too small/degenerate to trace a real polygon
   *  from, in which case the caller should fall back to a plain rectangle. */
  points: Point[] | null;
  /** #rrggbb — the region's average color, so the created zone matches the
   *  source image exactly instead of falling back to the app's own palette. */
  fill: string;
  areaPx: number;
};

const DEFAULT_COLOR_TOLERANCE = 32; // Euclidean RGB distance from a region's seed pixel
const DEFAULT_MIN_AREA_FRACTION = 0.0015; // below ~0.15% of the image: stray text/antialiasing noise, not a zone
const DEFAULT_MAX_AREA_FRACTION = 0.65; // above ~65%: almost certainly the page background, not a zone
const DEFAULT_MAX_ZONES = 40;
const MAX_POLYGON_POINTS = 48; // keeps the editor's point-drag UI usable and the saved layout small

/** Detects contiguous, similarly-colored regions in `imageData` and returns
 *  one DetectedZone per region, largest first, each with a polygon outline
 *  traced from its actual pixel boundary. Coordinates are in the same pixel
 *  space as `imageData` — the caller rescales into layout units. */
export function detectColorRegions(
  imageData: { data: Uint8ClampedArray; width: number; height: number },
  opts: { colorTolerance?: number; minAreaFraction?: number; maxAreaFraction?: number; maxZones?: number } = {}
): DetectedZone[] {
  const { data, width, height } = imageData;
  const colorTolerance = opts.colorTolerance ?? DEFAULT_COLOR_TOLERANCE;
  const minAreaPx = Math.max(12, Math.round((opts.minAreaFraction ?? DEFAULT_MIN_AREA_FRACTION) * width * height));
  const maxAreaPx = Math.round((opts.maxAreaFraction ?? DEFAULT_MAX_AREA_FRACTION) * width * height);
  const maxZones = opts.maxZones ?? DEFAULT_MAX_ZONES;
  const toleranceSq = colorTolerance * colorTolerance;

  const total = width * height;
  const visited = new Uint8Array(total);
  // -1 = not part of any accepted region. Filled in AFTER a region passes
  // the area filters (see below) — a discarded region's pixels stay -1, so
  // boundary tracing never has to special-case "this pixel used to belong
  // to something that got thrown away".
  const labels = new Int32Array(total).fill(-1);
  // Own stack rather than recursion (would blow the call stack on a large
  // contiguous region) or an Array-based queue (shift() is O(n) per pop,
  // too slow at image scale). Sized to the whole image — the worst case is
  // every pixel pushed once.
  const stack = new Int32Array(total);

  type RawRegion = { minX: number; minY: number; maxX: number; maxY: number; count: number; sumR: number; sumG: number; sumB: number; members: number[] };
  const zones: DetectedZone[] = [];

  for (let start = 0; start < total; start++) {
    if (visited[start]) continue;
    const sr = data[start * 4];
    const sg = data[start * 4 + 1];
    const sb = data[start * 4 + 2];
    const sa = data[start * 4 + 3];

    if (isBackgroundPixel(sr, sg, sb, sa)) {
      visited[start] = 1;
      continue;
    }

    let sp = 0;
    stack[sp++] = start;
    visited[start] = 1;

    const region: RawRegion = { minX: width, minY: height, maxX: 0, maxY: 0, count: 0, sumR: 0, sumG: 0, sumB: 0, members: [] };

    while (sp > 0) {
      const idx = stack[--sp];
      const x = idx % width;
      const y = (idx / width) | 0;
      const r = data[idx * 4];
      const g = data[idx * 4 + 1];
      const b = data[idx * 4 + 2];

      region.count++;
      region.sumR += r;
      region.sumG += g;
      region.sumB += b;
      region.members.push(idx);
      if (x < region.minX) region.minX = x;
      if (x > region.maxX) region.maxX = x;
      if (y < region.minY) region.minY = y;
      if (y > region.maxY) region.maxY = y;

      // 4-connected neighbours. Each block is written out explicitly rather
      // than through a shared helper so nothing here closes over mutable
      // loop state — every value a neighbour check needs is passed in
      // directly, which keeps this loop the whole story.
      if (x > 0) {
        const nIdx = idx - 1;
        if (!visited[nIdx]) {
          const nr = data[nIdx * 4], ng = data[nIdx * 4 + 1], nb = data[nIdx * 4 + 2], na = data[nIdx * 4 + 3];
          if (isBackgroundPixel(nr, ng, nb, na)) {
            visited[nIdx] = 1;
          } else {
            const dr = nr - sr, dg = ng - sg, db = nb - sb;
            if (dr * dr + dg * dg + db * db <= toleranceSq) {
              visited[nIdx] = 1;
              stack[sp++] = nIdx;
            }
          }
        }
      }
      if (x < width - 1) {
        const nIdx = idx + 1;
        if (!visited[nIdx]) {
          const nr = data[nIdx * 4], ng = data[nIdx * 4 + 1], nb = data[nIdx * 4 + 2], na = data[nIdx * 4 + 3];
          if (isBackgroundPixel(nr, ng, nb, na)) {
            visited[nIdx] = 1;
          } else {
            const dr = nr - sr, dg = ng - sg, db = nb - sb;
            if (dr * dr + dg * dg + db * db <= toleranceSq) {
              visited[nIdx] = 1;
              stack[sp++] = nIdx;
            }
          }
        }
      }
      if (y > 0) {
        const nIdx = idx - width;
        if (!visited[nIdx]) {
          const nr = data[nIdx * 4], ng = data[nIdx * 4 + 1], nb = data[nIdx * 4 + 2], na = data[nIdx * 4 + 3];
          if (isBackgroundPixel(nr, ng, nb, na)) {
            visited[nIdx] = 1;
          } else {
            const dr = nr - sr, dg = ng - sg, db = nb - sb;
            if (dr * dr + dg * dg + db * db <= toleranceSq) {
              visited[nIdx] = 1;
              stack[sp++] = nIdx;
            }
          }
        }
      }
      if (y < height - 1) {
        const nIdx = idx + width;
        if (!visited[nIdx]) {
          const nr = data[nIdx * 4], ng = data[nIdx * 4 + 1], nb = data[nIdx * 4 + 2], na = data[nIdx * 4 + 3];
          if (isBackgroundPixel(nr, ng, nb, na)) {
            visited[nIdx] = 1;
          } else {
            const dr = nr - sr, dg = ng - sg, db = nb - sb;
            if (dr * dr + dg * dg + db * db <= toleranceSq) {
              visited[nIdx] = 1;
              stack[sp++] = nIdx;
            }
          }
        }
      }
    }

    const w = region.maxX - region.minX + 1;
    const h = region.maxY - region.minY + 1;
    if (region.count < minAreaPx) continue; // noise — a handful of stray pixels, not a real zone
    if (w * h > maxAreaPx) continue; // almost certainly the page background, not a zone

    const regionIndex = zones.length;
    for (let i = 0; i < region.members.length; i++) labels[region.members[i]] = regionIndex;

    zones.push({
      x: region.minX,
      y: region.minY,
      width: w,
      height: h,
      points: null, // filled in below, once every region has a stable label
      fill: rgbToHex(Math.round(region.sumR / region.count), Math.round(region.sumG / region.count), Math.round(region.sumB / region.count)),
      areaPx: region.count,
    });
  }

  // Boundary tracing runs AFTER every region is labelled (not inside the
  // loop above) so a traced contour only ever tests against final labels —
  // no region can still be "pending" while another's boundary is walked.
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const isMember = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      return labels[y * width + x] === i;
    };

    // Topmost, then leftmost, member pixel — a valid Moore-tracing start
    // point (its west neighbour is guaranteed non-member).
    let startX = -1;
    let startY = -1;
    outer: for (let y = z.y; y <= z.y + z.height - 1; y++) {
      for (let x = z.x; x <= z.x + z.width - 1; x++) {
        if (isMember(x, y)) {
          startX = x;
          startY = y;
          break outer;
        }
      }
    }

    if (startX === -1) continue; // shouldn't happen — region had a positive pixel count

    const rawContour = traceBoundary(isMember, startX, startY, Math.min(z.areaPx * 8, 200_000));
    if (rawContour.length < 3) continue; // degenerate — caller falls back to a plain rectangle

    const epsilon = Math.max(1.2, Math.min(z.width, z.height) * 0.012);
    const simplified = simplifyClosedContour(rawContour, epsilon, MAX_POLYGON_POINTS);
    if (simplified.length < 3) continue;

    z.points = simplified.map((p) => ({
      x: clamp01((p.x - z.x) / Math.max(1, z.width)),
      y: clamp01((p.y - z.y) / Math.max(1, z.height)),
    }));
  }

  zones.sort((a, b) => b.areaPx - a.areaPx);
  return zones.slice(0, maxZones);
}

function isBackgroundPixel(r: number, g: number, b: number, a: number): boolean {
  if (a < 16) return true; // transparent
  return r > 246 && g > 246 && b > 246; // near-white canvas
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

// ---------------------------------------------------------------------------
// Boundary tracing (Moore-neighbor) and simplification (Douglas-Peucker)
// ---------------------------------------------------------------------------

// Clockwise, starting at West — matches the guaranteed-background direction
// from a topmost-then-leftmost start pixel.
const NEIGHBORS_CW: Point[] = [
  { x: -1, y: 0 }, // 0: W
  { x: -1, y: -1 }, // 1: NW
  { x: 0, y: -1 }, // 2: N
  { x: 1, y: -1 }, // 3: NE
  { x: 1, y: 0 }, // 4: E
  { x: 1, y: 1 }, // 5: SE
  { x: 0, y: 1 }, // 6: S
  { x: -1, y: 1 }, // 7: SW
];

/** Walks the outer boundary of a connected pixel region (Moore-neighbor
 *  tracing) starting from a topmost-then-leftmost member pixel. Returns the
 *  ordered pixel-center points of the boundary, in the region's own image
 *  pixel space. `maxSteps` is a hard backstop — always finite even if some
 *  pathological input (a one-pixel-wide spiral, say) would otherwise trace
 *  far longer than any real venue-diagram zone ever would. */
function traceBoundary(isMember: (x: number, y: number) => boolean, startX: number, startY: number, maxSteps: number): Point[] {
  const contour: Point[] = [];
  let cx = startX;
  let cy = startY;
  // West is guaranteed non-member at the start pixel (topmost-then-leftmost).
  let backtrackDir = 0;
  let firstStepDir = -1;

  for (let step = 0; step < maxSteps; step++) {
    contour.push({ x: cx, y: cy });

    let found = -1;
    for (let k = 1; k <= 8; k++) {
      const dirIdx = (backtrackDir + k) % 8;
      const nx = cx + NEIGHBORS_CW[dirIdx].x;
      const ny = cy + NEIGHBORS_CW[dirIdx].y;
      if (isMember(nx, ny)) {
        found = dirIdx;
        break;
      }
    }
    if (found === -1) break; // isolated pixel — nothing left to trace

    if (cx === startX && cy === startY) {
      if (firstStepDir === -1) {
        firstStepDir = found;
      } else if (found === firstStepDir) {
        break; // back at the start pixel about to repeat its first move — loop closed
      }
    }

    cx += NEIGHBORS_CW[found].x;
    cy += NEIGHBORS_CW[found].y;
    backtrackDir = (found + 4) % 8;
  }

  return contour;
}

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/** Standard recursive Douglas-Peucker over an OPEN polyline — first and last
 *  points are always kept, everything within `epsilon` of the straight line
 *  between the current segment's endpoints is dropped. */
function douglasPeucker(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) return points;
  const a = points[0];
  const b = points[points.length - 1];
  let maxDist = 0;
  let maxIdx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], a, b);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = douglasPeucker(points.slice(0, maxIdx + 1), epsilon);
    const right = douglasPeucker(points.slice(maxIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

/** Simplifies a CLOSED contour by splitting it into two open chains at the
 *  point farthest from the start (a stable anchor for each half) and
 *  running Douglas-Peucker on each independently. Re-runs with a doubling
 *  epsilon if the result still exceeds `maxPoints`, so a very detailed
 *  boundary degrades to "fewer, coarser points" rather than ever blowing
 *  past a size the editor's point-drag UI can't reasonably handle. */
function simplifyClosedContour(points: Point[], epsilon: number, maxPoints: number): Point[] {
  if (points.length < 4) return points;

  let result = points;
  let currentEpsilon = epsilon;
  for (let attempt = 0; attempt < 8; attempt++) {
    let maxDist = 0;
    let splitIdx = Math.floor(points.length / 2);
    for (let i = 1; i < points.length; i++) {
      const d = Math.hypot(points[i].x - points[0].x, points[i].y - points[0].y);
      if (d > maxDist) {
        maxDist = d;
        splitIdx = i;
      }
    }
    const chainA = points.slice(0, splitIdx + 1);
    const chainB = points.slice(splitIdx).concat([points[0]]);
    const simpA = douglasPeucker(chainA, currentEpsilon);
    const simpB = douglasPeucker(chainB, currentEpsilon);
    result = simpA.slice(0, -1).concat(simpB.slice(0, -1));

    if (result.length <= maxPoints) break;
    currentEpsilon *= 1.8;
  }

  // Last-resort uniform decimation — only reachable on a pathologically
  // detailed boundary that eight epsilon-doublings still didn't tame.
  if (result.length > maxPoints) {
    const stride = Math.ceil(result.length / maxPoints);
    result = result.filter((_, i) => i % stride === 0);
  }

  return result;
}
