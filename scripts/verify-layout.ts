/**
 * Seating layout verification — run with `npm run verify:layout`.
 *
 * Covers the pure geometry and validation in lib/layout-shapes.ts, which both
 * the admin editor and the customer map depend on. A bug here doesn't crash —
 * it silently renders a zone in the wrong place, or lets an invalid layout go
 * live — so it's worth pinning down explicitly.
 */

import {
  DEFAULT_POLYGON,
  MARKER_KINDS,
  SHAPE_TYPES,
  LABEL_PX,
  SOLD_OUT_COLORS,
  ZONE_PALETTE,
  darken,
  defaultSizeFor,
  elementTransform,
  elementsBounds,
  labelCounterRotate,
  lighten,
  scaleToUnits,
  shapePath,
  snap,
  validateLayout,
  zoneColors,
  zoneLabelLines,
  type LayoutElement,
} from "../lib/layout-shapes";

let passed = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else failures.push(`${name}\n    expected: ${e}\n    actual:   ${a}`);
}

function checkTrue(name: string, value: boolean) {
  if (value) passed++;
  else failures.push(`${name}\n    expected true`);
}

function el(over: Partial<LayoutElement> = {}): LayoutElement {
  return {
    id: "e1",
    elementType: "TICKET_ZONE",
    shapeType: "RECTANGLE",
    name: "Zone",
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    rotation: 0,
    zIndex: 0,
    ticketTypeId: "tt1",
    gateId: null,
    markerKind: null,
    points: null,
    displaySettings: null,
    ...over,
  };
}

// ---------------------------------------------------------------------------
// Every shape type must produce a closed, finite path. A NaN anywhere in a
// path silently renders nothing at all — the shape just vanishes, with no
// error, which is very hard to debug from a screenshot.
// ---------------------------------------------------------------------------
for (const shapeType of SHAPE_TYPES) {
  const d = shapePath(el({ shapeType, points: shapeType === "POLYGON" ? DEFAULT_POLYGON : null }));
  checkTrue(`${shapeType} produces a path`, d.length > 0);
  checkTrue(`${shapeType} path has no NaN`, !d.includes("NaN"));
  checkTrue(`${shapeType} path is closed`, d.trim().endsWith("Z"));
}

// A degenerate (zero-size) element must still yield a drawable path rather
// than dividing by zero — reachable mid-resize before the floor clamps.
checkTrue("zero-size element still produces a finite path", !shapePath(el({ width: 0, height: 0 })).includes("NaN"));

// A polygon with too few points falls back to the default rather than
// producing an open, invisible path.
checkTrue(
  "polygon with 2 points falls back to the default shape",
  !shapePath(el({ shapeType: "POLYGON", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })).includes("NaN")
);

// ---------------------------------------------------------------------------
// Transform: rotation is about the element's own centre, not the origin.
// ---------------------------------------------------------------------------
check("transform places and rotates about the centre", elementTransform(el({ x: 10, y: 20, rotation: 45 })), "translate(10 20) rotate(45 50 25)");

// ---------------------------------------------------------------------------
// Label counter-rotation. A rotated zone must keep its text horizontal —
// without this a wing angled to hug the side of a venue renders its price
// upside-down, which is unreadable rather than merely untidy.
// ---------------------------------------------------------------------------
check("an unrotated element needs no counter-rotation", labelCounterRotate(el({ rotation: 0 })), "");
check("a rotated element counter-rotates its label about the same centre", labelCounterRotate(el({ rotation: 100 })), "rotate(-100 50 25)");
check("counter-rotation cancels the element rotation exactly", labelCounterRotate(el({ rotation: 270 })), "rotate(-270 50 25)");

// ---------------------------------------------------------------------------
// Depth shading — the extruded wall colour is derived from the zone's own
// fill, so a custom colour set by an admin gets a correct shadow for free.
// ---------------------------------------------------------------------------
check("darken produces a valid, darker hex", darken("#DCE8FF", 0.26), "#a3acbd");
check("lighten moves toward white", lighten("#DCE8FF", 0.55), "#eff5ff");
check("darken is a no-op at zero", darken("#DCE8FF", 0), "#dce8ff");
check("lighten fully saturates to white", lighten("#000000", 1), "#ffffff");
check("darken fully saturates to black", darken("#FFFFFF", 1), "#000000");
// Malformed input must pass through rather than emitting "#NaNNaNNaN", which
// SVG treats as an invalid paint and drops the fill entirely.
check("a malformed colour is returned untouched", darken("not-a-color", 0.3), "not-a-color");
check("a shorthand hex is returned untouched", lighten("#FFF", 0.3), "#FFF");
checkTrue("every palette entry darkens to a valid hex", ZONE_PALETTE.every((p) => /^#[0-9a-f]{6}$/.test(darken(p.fill, 0.26))));

// ---------------------------------------------------------------------------
// Screen-constant sizing. Labels are specified in PIXELS and converted to
// layout units by the current scale — the bug this fixes was font sizes given
// directly in layout units, which rendered a 15px label at ~5px once a
// 1200-unit canvas was squeezed into a 430px editor panel.
// ---------------------------------------------------------------------------
{
  // A label must come back to its intended pixel size at any scale.
  for (const [label, unitsPerPixel] of [
    ["narrow editor panel", 1200 / 430],
    ["full-width desktop", 1200 / 1100],
    ["phone", 1200 / 360],
    ["zoomed in", 300 / 900],
  ] as [string, number][]) {
    const renderedPx = scaleToUnits(LABEL_PX.zoneTitle, unitsPerPixel) / unitsPerPixel;
    checkTrue(`label renders at its intended size — ${label}`, Math.abs(renderedPx - LABEL_PX.zoneTitle) < 0.001);
  }

  // Degenerate scales must not collapse text to zero or NaN, which would make
  // it silently invisible rather than merely wrong.
  check("a zero scale falls back to 1:1", scaleToUnits(15, 0), 15);
  check("a negative scale falls back to 1:1", scaleToUnits(15, -3), 15);
  check("a NaN scale falls back to 1:1", scaleToUnits(15, Number.NaN), 15);
}

// ---------------------------------------------------------------------------
// Zone label contrast. Text sits directly on the zone fill, so every palette
// entry has to clear WCAG AA (4.5:1) or prices become unreadable on some
// zones but not others — the kind of inconsistency that only shows up once a
// venue happens to use the sixth colour.
// ---------------------------------------------------------------------------
{
  const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const luminance = (hex: string) => {
    const c = hex.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(c.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  for (const [i, p] of ZONE_PALETTE.entries()) {
    checkTrue(`zone palette ${i} text clears WCAG AA on its fill`, contrast(p.text, p.fill) >= 4.5);
  }
  checkTrue("sold-out text clears WCAG AA on its fill", contrast(SOLD_OUT_COLORS.text, SOLD_OUT_COLORS.fill) >= 4.5);
}

// ---------------------------------------------------------------------------
// Snapping
// ---------------------------------------------------------------------------
check("snaps to the nearest grid step", snap(47, 20, true), 40);
check("snaps upward past the midpoint", snap(51, 20, true), 60);
check("returns the raw value when snapping is off", snap(47, 20, false), 47);
check("a zero grid size cannot divide by zero", snap(47, 0, true), 47);

// ---------------------------------------------------------------------------
// Bounds — used by fit-to-screen and by the customer view's framing. A
// rotated shape's corners must be included, or a rotated zone near an edge
// gets clipped out of view.
// ---------------------------------------------------------------------------
check("bounds of a single unrotated element", elementsBounds([el({ x: 10, y: 20, width: 100, height: 50 })]), {
  x: 10,
  y: 20,
  width: 100,
  height: 50,
});

{
  const rotated = elementsBounds([el({ x: 0, y: 0, width: 100, height: 50, rotation: 90 })]);
  // Rotating a 100x50 box 90° about its centre gives a 50x100 footprint,
  // offset so it stays centred on the same point.
  checkTrue("a rotated element's bounds follow its rotated corners", !!rotated && Math.round(rotated.width) === 50 && Math.round(rotated.height) === 100);
}

check("bounds of an empty layout are null", elementsBounds([]), null);

{
  const multi = elementsBounds([el({ x: 0, y: 0, width: 100, height: 100 }), el({ id: "e2", x: 300, y: 200, width: 100, height: 100 })]);
  check("bounds span every element", multi, { x: 0, y: 0, width: 400, height: 300 });
}

// ---------------------------------------------------------------------------
// Validation — what may and may not be saved live.
// ---------------------------------------------------------------------------
check("an empty layout is rejected", validateLayout([], ["tt1"]).length, 1);
check("a mapped zone passes", validateLayout([el()], ["tt1"]).length, 0);
check("an unmapped zone is rejected", validateLayout([el({ ticketTypeId: null })], ["tt1"]).length, 1);
check("a zone pointing at a deleted ticket type is rejected", validateLayout([el({ ticketTypeId: "gone" })], ["tt1"]).length, 1);

// Duplicate mappings are a legitimate design — one ticket type covering two
// physical areas — and must NOT be treated as an error.
check(
  "two zones mapped to one ticket type are allowed",
  validateLayout([el({ id: "a" }), el({ id: "b", name: "Right wing" })], ["tt1"]).length,
  0
);

// Non-zone elements never need a ticket mapping.
check(
  "a stage with no ticket mapping is fine",
  validateLayout([el({ elementType: "STAGE", ticketTypeId: null })], ["tt1"]).length,
  0
);
check(
  "venue markers need no ticket mapping",
  validateLayout([el({ elementType: "MARKER", markerKind: "ENTRY", ticketTypeId: null })], ["tt1"]).length,
  0
);

// ---------------------------------------------------------------------------
// Labels — price always comes from live ticket data, never the element.
// ---------------------------------------------------------------------------
check("zone shows ticket name and price", zoneLabelLines(el(), { name: "VIP", price: 1499 }), ["VIP", "₹1,499"]);
check("price can be hidden", zoneLabelLines(el({ displaySettings: { showPrice: false } }), { name: "VIP", price: 1499 }), ["VIP"]);
check("name can be hidden", zoneLabelLines(el({ displaySettings: { showName: false } }), { name: "VIP", price: 1499 }), ["Zone", "₹1,499"]);
check("an unmapped zone falls back to its own name", zoneLabelLines(el({ ticketTypeId: null }), null), ["Zone"]);
check("a null price renders no price line", zoneLabelLines(el(), { name: "VIP", price: null }), ["VIP"]);

// ---------------------------------------------------------------------------
// Palette + defaults
// ---------------------------------------------------------------------------
checkTrue("zone colours cycle rather than running off the end", zoneColors(99).fill.startsWith("#"));
checkTrue("a stage gets a wide default size", defaultSizeFor("RECTANGLE", "STAGE").width > defaultSizeFor("RECTANGLE", "STAGE").height);
checkTrue("a circle defaults to a square box", defaultSizeFor("CIRCLE", "TICKET_ZONE").width === defaultSizeFor("CIRCLE", "TICKET_ZONE").height);
checkTrue("every marker kind has a label", MARKER_KINDS.every((k) => typeof k === "string" && k.length > 0));

// ---------------------------------------------------------------------------

console.log(`\n${passed} checks passed.`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n`);
  for (const f of failures) console.error(`  ✗ ${f}\n`);
  process.exit(1);
}
console.log("All seating layout checks passed.\n");
