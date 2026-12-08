/**
 * Venue layout geometry — the shape vocabulary shared by the admin editor and
 * the customer-facing map.
 *
 * PURE by design: no React, no prisma, no DOM. Both renderers import the same
 * path-building functions, which is what guarantees a zone the admin drew is
 * the identical polygon the customer clicks. If the editor built its own
 * paths, the two would drift the first time either changed.
 *
 * ---------------------------------------------------------------------------
 * Coordinate model
 * ---------------------------------------------------------------------------
 * Every element stores an axis-aligned box (x, y, width, height) in LAYOUT
 * UNITS — an abstract space sized by EventLayout.canvasWidth/Height — plus a
 * `rotation` in degrees applied about the box's own centre at render time.
 *
 * Rotation is deliberately NOT baked into the stored points. Keeping the box
 * axis-aligned means resize handles stay predictable after a rotation, and
 * the customer renderer reproduces the editor's preview with one SVG
 * transform rather than re-deriving vertices.
 *
 * Layout units are not pixels. The customer view fits the whole canvas box
 * into whatever viewport it has, so one stored layout renders correctly on a
 * 27-inch monitor and a phone without anything stored per-breakpoint.
 */

export const ELEMENT_TYPES = ["TICKET_ZONE", "STAGE", "MARKER", "TEXT"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const SHAPE_TYPES = ["RECTANGLE", "CIRCLE", "TRIANGLE", "ARC", "L_SHAPE", "POLYGON"] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];

export const MARKER_KINDS = [
  "ENTRY",
  "EXIT",
  "GATE",
  "FOOD",
  "WASHROOM",
  "PARKING",
  "HELP_DESK",
  "SECURITY",
  "FIRST_AID",
  "BAR",
  "MERCHANDISE",
] as const;
export type MarkerKind = (typeof MARKER_KINDS)[number];

export const MARKER_LABELS: Record<MarkerKind, string> = {
  ENTRY: "Entry",
  EXIT: "Exit",
  GATE: "Gate",
  FOOD: "Food",
  WASHROOM: "Washroom",
  PARKING: "Parking",
  HELP_DESK: "Help Desk",
  SECURITY: "Security",
  FIRST_AID: "First Aid",
  BAR: "Bar",
  MERCHANDISE: "Merchandise",
};

export type Point = { x: number; y: number };

export type DisplaySettings = {
  showName?: boolean;
  showPrice?: boolean;
  fill?: string;
  textColor?: string;
};

export type LayoutElement = {
  id: string;
  elementType: ElementType;
  shapeType: ShapeType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  ticketTypeId: string | null;
  gateId: string | null;
  markerKind: MarkerKind | null;
  /** Normalized 0..1 within the element's own box — so a polygon keeps its
   *  shape when the box is resized, instead of every vertex needing a rewrite. */
  points: Point[] | null;
  displaySettings: DisplaySettings | null;
};

export type LayoutCanvas = {
  canvasWidth: number;
  canvasHeight: number;
  gridEnabled: boolean;
  snapToGrid: boolean;
  gridSize: number;
};

/** Palette for ticket zones. Zones are auto-coloured by their position in the
 *  ticket-type list so two adjacent zones are always visually distinct without
 *  the admin having to pick colours — but `displaySettings.fill` overrides it
 *  when they want to. Values are deliberately light: zone labels sit on top,
 *  and dark fills would force a second text-colour decision per shape. */
export const ZONE_PALETTE = [
  { fill: "#BFD5FF", stroke: "#2B57D6", text: "#122559" },
  { fill: "#B8EBD7", stroke: "#12855A", text: "#0A4A34" },
  { fill: "#FBDFAE", stroke: "#C2811A", text: "#5C3A05" },
  { fill: "#F8CEDD", stroke: "#C43F6E", text: "#5C1B31" },
  { fill: "#D8D5FB", stroke: "#6259CE", text: "#2B2568" },
  { fill: "#FBD4C4", stroke: "#C64A21", text: "#5A210E" },
];

export function zoneColors(index: number) {
  return ZONE_PALETTE[index % ZONE_PALETTE.length];
}

export const STAGE_COLORS = { fill: "#333D58", stroke: "#161C2C", text: "#FFFFFF" };
export const MARKER_COLORS = { fill: "#EEF0F4", stroke: "#CBD0DB", text: "#333D58" };

/** Anything a customer can't buy right now. Red rather than grey: a greyed
 *  zone reads as "decoration" and gets ignored, whereas the whole point is to
 *  tell someone scanning the map that this specific block is gone. Uses the
 *  app's existing danger red so it matches the rest of the UI. */
export const SOLD_OUT_COLORS = { fill: "#FBD5D5", stroke: "#D93A3A", text: "#8C2020" };

/** A zone whose ticket type is configured but whose sale window hasn't
 *  opened yet — deliberately blue, not red: it's a "not yet", not a "gone".
 *  Sharing SOLD_OUT's visual language (badge + muted zone colour) would make
 *  a customer scanning the map think an upcoming phase is unavailable for
 *  good, when really it's still worth checking back for. */
export const UPCOMING_COLORS = { fill: "#DBEAFE", stroke: "#2B6CB0", text: "#1E3A5F" };

/** A zone whose ticket type has no active phase AND nothing scheduled next
 *  — there is genuinely nothing to wait for, but the zone still needs to be
 *  drawn: the seating map is there to show a customer the whole venue, not
 *  just the parts that happen to be on sale this minute. Neutral grey,
 *  distinct from both SOLD_OUT (red — this specific stock ran out) and
 *  UPCOMING (blue — worth checking back). */
export const CLOSED_COLORS = { fill: "#E4E7EC", stroke: "#667085", text: "#344054" };

/**
 * Label sizes in SCREEN PIXELS, not layout units.
 *
 * This distinction is the whole reason labels were previously unreadable. An
 * SVG scales its entire coordinate system to fit the element, so a font-size
 * expressed in layout units shrinks with everything else: a 1200-unit canvas
 * rendered into a 430px panel scales by 0.36, turning `fontSize={15}` into
 * about 5px on screen.
 *
 * Callers convert these with `unitsPerPixel` (see labelFontSize below), so a
 * label is the same physical size whatever the canvas dimensions, the panel
 * width, or the zoom level.
 */
export const LABEL_PX = {
  zoneTitle: 15,
  zonePrice: 13,
  stage: 14,
  marker: 12,
  badge: 10,
};

/** Converts a screen-pixel size into layout units for the current view.
 *  `unitsPerPixel` is viewBoxWidth / renderedWidthInPixels. */
export function scaleToUnits(px: number, unitsPerPixel: number): number {
  return px * (Number.isFinite(unitsPerPixel) && unitsPerPixel > 0 ? unitsPerPixel : 1);
}

/** Default normalized polygon for a fresh POLYGON element — a pentagon, so
 *  it's immediately recognisable as editable rather than looking like a
 *  rectangle the admin might mistake for one. */
export const DEFAULT_POLYGON: Point[] = [
  { x: 0.5, y: 0 },
  { x: 1, y: 0.38 },
  { x: 0.82, y: 1 },
  { x: 0.18, y: 1 },
  { x: 0, y: 0.38 },
];

/** Default normalized control points for an ARC (a curved seating bank —
 *  the classic "balcony" sweep). Four points: the two ends and the two
 *  control offsets, consumed by arcPath() below. */
export const DEFAULT_ARC_CURVE = 0.4;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function snap(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

/** Builds the SVG `d`/points geometry for an element, in its own local space
 *  (0,0 to width,height). The caller positions and rotates it with a single
 *  transform, so this never needs to know where on the canvas it sits. */
export function shapePath(el: Pick<LayoutElement, "shapeType" | "width" | "height" | "points">): string {
  const w = Math.max(1, el.width);
  const h = Math.max(1, el.height);

  switch (el.shapeType) {
    case "RECTANGLE":
      // Slightly rounded, matching the app's rounded-xl language.
      return roundedRectPath(w, h, Math.min(8, w / 8, h / 8));

    case "CIRCLE":
      // An ellipse rather than a circle so it fills a non-square box —
      // "Circle / Oval" in the tool list.
      return ellipsePath(w, h);

    case "TRIANGLE":
      return `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`;

    case "ARC":
      return arcPath(w, h);

    case "L_SHAPE":
      // Notch cut from the top-right quadrant.
      return `M 0 0 L ${w * 0.55} 0 L ${w * 0.55} ${h * 0.55} L ${w} ${h * 0.55} L ${w} ${h} L 0 ${h} Z`;

    case "POLYGON": {
      const pts = el.points && el.points.length >= 3 ? el.points : DEFAULT_POLYGON;
      return `M ${pts.map((p) => `${p.x * w} ${p.y * h}`).join(" L ")} Z`;
    }

    default:
      return roundedRectPath(w, h, 4);
  }
}

function roundedRectPath(w: number, h: number, r: number): string {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  return [
    `M ${radius} 0`,
    `H ${w - radius}`,
    `A ${radius} ${radius} 0 0 1 ${w} ${radius}`,
    `V ${h - radius}`,
    `A ${radius} ${radius} 0 0 1 ${w - radius} ${h}`,
    `H ${radius}`,
    `A ${radius} ${radius} 0 0 1 0 ${h - radius}`,
    `V ${radius}`,
    `A ${radius} ${radius} 0 0 1 ${radius} 0`,
    "Z",
  ].join(" ");
}

function ellipsePath(w: number, h: number): string {
  const rx = w / 2;
  const ry = h / 2;
  return `M 0 ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 0 ${ry} Z`;
}

/** A curved band — the shape a balcony or a tiered seating bank actually is.
 *  Both edges bow by the same amount so the band keeps a constant visual
 *  thickness, which a naive single-curve path does not. */
function arcPath(w: number, h: number): string {
  const bow = h * DEFAULT_ARC_CURVE * 2;
  return [
    `M 0 ${h}`,
    `Q ${w / 2} ${h - bow} ${w} ${h}`,
    `L ${w} ${h * 0.55}`,
    `Q ${w / 2} ${h * 0.55 - bow} 0 ${h * 0.55}`,
    "Z",
  ].join(" ");
}

/** The SVG transform that places an element on the canvas. Rotation is about
 *  the element's own centre — the behaviour a user expects when dragging a
 *  rotate handle. */
export function elementTransform(el: Pick<LayoutElement, "x" | "y" | "width" | "height" | "rotation">): string {
  const cx = el.width / 2;
  const cy = el.height / 2;
  return `translate(${el.x} ${el.y}) rotate(${el.rotation} ${cx} ${cy})`;
}

/**
 * Counter-rotation for an element's LABEL, applied to a group nested inside
 * the element's own transform.
 *
 * Without this, a zone rotated to hug the side of a venue drags its text
 * round with it — a wing rotated 100° renders "VVIP ₹1,999" sideways and
 * upside-down, which is exactly the state a customer can't read. Undoing the
 * rotation on the text alone keeps every label horizontal no matter how the
 * shape is angled, which is how real venue maps set type.
 */
export function labelCounterRotate(el: Pick<LayoutElement, "width" | "height" | "rotation">): string {
  if (!el.rotation) return "";
  return `rotate(${-el.rotation} ${el.width / 2} ${el.height / 2})`;
}

// ---------------------------------------------------------------------------
// Depth
// ---------------------------------------------------------------------------

/** How far the extruded "side wall" of a zone drops below its top face, in
 *  layout units. Small on purpose: this is a floor plan with a hint of
 *  thickness, not an isometric projection. Anything larger starts to hide the
 *  zone behind it, which matters on a tightly-packed venue. */
export const EXTRUSION_DEPTH = 9;
export const STAGE_EXTRUSION_DEPTH = 14;

/** Darkens a #rrggbb colour by `amount` (0..1). Used for the extruded side
 *  wall beneath each shape, so the depth colour is always derived from the
 *  zone's own fill rather than hard-coded per palette entry — a custom fill
 *  set by an admin gets a correct shadow for free. */
export function darken(hex: string, amount: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const n = parseInt(clean, 16);
  const r = Math.max(0, Math.round(((n >> 16) & 255) * (1 - amount)));
  const g = Math.max(0, Math.round(((n >> 8) & 255) * (1 - amount)));
  const b = Math.max(0, Math.round((n & 255) * (1 - amount)));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Lightens a #rrggbb colour toward white by `amount` (0..1) — the top-face
 *  highlight that sells the "lit from above" read. */
export function lighten(hex: string, amount: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const n = parseInt(clean, 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * amount));
  const g = Math.min(255, Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * amount));
  const b = Math.min(255, Math.round((n & 255) + (255 - (n & 255)) * amount));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Axis-aligned bounds of every element, used by fit-to-screen and by the
 *  customer view to frame the map tightly instead of showing empty canvas.
 *  Rotation is accounted for by taking the rotated corners, so a rotated
 *  shape near an edge isn't clipped. */
export function elementsBounds(elements: LayoutElement[]): { x: number; y: number; width: number; height: number } | null {
  if (elements.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rad = (el.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    for (const [dx, dy] of [
      [-el.width / 2, -el.height / 2],
      [el.width / 2, -el.height / 2],
      [el.width / 2, el.height / 2],
      [-el.width / 2, el.height / 2],
    ]) {
      const px = cx + dx * cos - dy * sin;
      const py = cy + dx * sin + dy * cos;
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
  }

  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

/** Default size for a newly-added element, by shape. Sized so a fresh shape
 *  reads as a venue zone immediately rather than a tiny square the admin has
 *  to resize before it means anything. */
export function defaultSizeFor(shapeType: ShapeType, elementType: ElementType): { width: number; height: number } {
  if (elementType === "STAGE") return { width: 320, height: 70 };
  if (elementType === "MARKER") return { width: 90, height: 60 };
  if (elementType === "TEXT") return { width: 160, height: 40 };

  switch (shapeType) {
    case "CIRCLE":
      return { width: 180, height: 180 };
    case "TRIANGLE":
      return { width: 200, height: 160 };
    case "ARC":
      return { width: 420, height: 140 };
    case "L_SHAPE":
      return { width: 240, height: 200 };
    case "POLYGON":
      return { width: 220, height: 200 };
    default:
      return { width: 280, height: 120 };
  }
}

export type ValidationIssue = { elementId: string | null; message: string };

/**
 * Validates a layout before it's saved.
 *
 * Deliberately permissive about DUPLICATE ticket mappings: one ticket type
 * legitimately covers several physical areas ("VIP left wing" and "VIP right
 * wing"), so duplicates are a normal design, not an error.
 *
 * What it does reject is a saved state that would render a broken customer
 * map — an empty layout, or a ticket zone that points at nothing (or at a
 * ticket type that no longer exists on this event).
 */
export function validateLayout(
  elements: LayoutElement[],
  validTicketTypeIds: string[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (elements.length === 0) {
    issues.push({ elementId: null, message: "Add at least one element before saving the layout." });
    return issues;
  }

  const valid = new Set(validTicketTypeIds);

  for (const el of elements) {
    if (el.elementType !== "TICKET_ZONE") continue;

    if (!el.ticketTypeId) {
      issues.push({ elementId: el.id, message: `"${el.name}" isn't mapped to a ticket type yet.` });
      continue;
    }
    if (!valid.has(el.ticketTypeId)) {
      // Reachable when a ticket type was deleted in another tab while the
      // editor was open — the mapping is stale rather than merely missing,
      // so the message says so.
      issues.push({
        elementId: el.id,
        message: `"${el.name}" is mapped to a ticket type that no longer exists. Re-map it or change it to a venue marker.`,
      });
    }
  }

  return issues;
}

/** Human label for a zone, combining the ticket name and its live price
 *  according to the element's display settings. Price always comes from the
 *  caller's ticket data — never stored on the element — so a price change in
 *  the ticket system shows on the map immediately. */
export function zoneLabelLines(
  el: LayoutElement,
  ticket: { name: string; price: number | null } | null
): string[] {
  const settings = el.displaySettings ?? {};
  const showName = settings.showName !== false;
  const showPrice = settings.showPrice !== false;
  const lines: string[] = [];

  if (showName) lines.push(ticket?.name ?? el.name);
  else if (el.name) lines.push(el.name);

  if (showPrice && ticket?.price != null) lines.push(`₹${ticket.price.toLocaleString("en-IN")}`);

  return lines;
}
