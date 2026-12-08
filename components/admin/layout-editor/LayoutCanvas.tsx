"use client";

import { useCallback, useRef, useState } from "react";
import { LABEL_PX, scaleToUnits } from "@/lib/layout-shapes";
import { useSvgScale } from "@/lib/use-svg-scale";
import {
  EXTRUSION_DEPTH,
  MARKER_COLORS,
  STAGE_COLORS,
  STAGE_EXTRUSION_DEPTH,
  darken,
  elementTransform,
  labelCounterRotate,
  lighten,
  shapePath,
  snap,
  zoneColors,
  zoneLabelLines,
  type LayoutElement,
  type Point,
} from "@/lib/layout-shapes";
import type { EditorViewport } from "./useLayoutEditor";

/**
 * The interactive venue canvas.
 *
 * Built on plain SVG plus pointer events rather than a canvas library. The
 * project had no drag/drop or canvas dependency installed, and SVG buys three
 * things a <canvas> would have cost extra work to get back: elements are real
 * DOM nodes (so hit-testing, focus and keyboard access come free), the same
 * shape code renders the customer map, and it scales to any viewport without
 * a resolution decision.
 *
 * Pointer events (not mouse events) mean drag, resize and rotate work
 * identically with a trackpad, a mouse and a stylus, and setPointerCapture
 * keeps a gesture alive when the pointer leaves the shape mid-drag — the
 * usual cause of "my shape stopped following the cursor".
 */

export type TicketTypeOption = { id: string; name: string; active: boolean; price: number | null };

type Gesture =
  | { kind: "none" }
  | { kind: "drag"; id: string; startX: number; startY: number; originX: number; originY: number }
  | { kind: "resize"; id: string; handle: string; startX: number; startY: number; box: { x: number; y: number; width: number; height: number } }
  | { kind: "rotate"; id: string; centerX: number; centerY: number; startAngle: number; startRotation: number }
  | { kind: "pan"; startX: number; startY: number; originPanX: number; originPanY: number }
  | { kind: "point"; id: string; index: number };

const HANDLES = [
  { key: "nw", fx: 0, fy: 0 },
  { key: "n", fx: 0.5, fy: 0 },
  { key: "ne", fx: 1, fy: 0 },
  { key: "e", fx: 1, fy: 0.5 },
  { key: "se", fx: 1, fy: 1 },
  { key: "s", fx: 0.5, fy: 1 },
  { key: "sw", fx: 0, fy: 1 },
  { key: "w", fx: 0, fy: 0.5 },
];

const MIN_SIZE = 24;

export function LayoutCanvas({
  elements,
  selectedId,
  onSelect,
  viewport,
  setViewport,
  canvasWidth,
  canvasHeight,
  gridEnabled,
  snapToGrid,
  gridSize,
  tool,
  ticketTypes,
  onPreview,
  onGestureEnd,
  editingPoints,
}: {
  elements: LayoutElement[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  viewport: EditorViewport;
  setViewport: (v: EditorViewport) => void;
  canvasWidth: number;
  canvasHeight: number;
  gridEnabled: boolean;
  snapToGrid: boolean;
  gridSize: number;
  tool: "select" | "pan";
  ticketTypes: TicketTypeOption[];
  onPreview: (next: LayoutElement[] | ((prev: LayoutElement[]) => LayoutElement[])) => void;
  onGestureEnd: (before: LayoutElement[]) => void;
  editingPoints: boolean;
}) {
  const gesture = useRef<Gesture>({ kind: "none" });
  // Snapshot taken when a gesture starts, handed back on pointerup so the
  // whole drag collapses into a single undo entry.
  const gestureStart = useRef<LayoutElement[]>([]);
  const [cursor, setCursor] = useState<string>("default");

  const ticketById = new Map(ticketTypes.map((t) => [t.id, t]));
  const ticketIndex = new Map(ticketTypes.map((t, i) => [t.id, i]));

  // Layout units per screen pixel. Labels, handles and stroke weights are all
  // expressed in pixels and converted through this, so they stay a constant
  // physical size no matter the canvas dimensions or zoom — without it a
  // 15-unit label renders at ~5px in a narrow editor panel.
  const { ref: svgRef, unitsPerPixel } = useSvgScale(canvasWidth / viewport.zoom);
  const u = (px: number) => scaleToUnits(px, unitsPerPixel);
  const HANDLE = u(11);
  const HAIRLINE = u(1);

  /** Screen pixels -> layout units. Every gesture works in layout units so
   *  zoom never changes how far a shape moves per pixel of pointer travel. */
  const toLayout = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / (canvasWidth / viewport.zoom);
      return {
        x: (clientX - rect.left) / scale + viewport.panX,
        y: (clientY - rect.top) / scale + viewport.panY,
      };
    },
    [canvasWidth, viewport.zoom, viewport.panX, viewport.panY]
  );

  function beginGesture(next: Gesture) {
    gestureStart.current = elements;
    gesture.current = next;
  }

  function handlePointerDownShape(e: React.PointerEvent, el: LayoutElement) {
    if (tool === "pan") return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    onSelect(el.id);
    const p = toLayout(e.clientX, e.clientY);
    beginGesture({ kind: "drag", id: el.id, startX: p.x, startY: p.y, originX: el.x, originY: el.y });
  }

  function handlePointerDownHandle(e: React.PointerEvent, el: LayoutElement, handle: string) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toLayout(e.clientX, e.clientY);
    beginGesture({
      kind: "resize",
      id: el.id,
      handle,
      startX: p.x,
      startY: p.y,
      box: { x: el.x, y: el.y, width: el.width, height: el.height },
    });
  }

  function handlePointerDownRotate(e: React.PointerEvent, el: LayoutElement) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const p = toLayout(e.clientX, e.clientY);
    beginGesture({
      kind: "rotate",
      id: el.id,
      centerX: cx,
      centerY: cy,
      startAngle: (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI,
      startRotation: el.rotation,
    });
  }

  function handlePointerDownPoint(e: React.PointerEvent, el: LayoutElement, index: number) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    beginGesture({ kind: "point", id: el.id, index });
  }

  function handleBackgroundPointerDown(e: React.PointerEvent) {
    if (tool === "pan" || e.button === 1) {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      gestureStart.current = elements;
      gesture.current = { kind: "pan", startX: e.clientX, startY: e.clientY, originPanX: viewport.panX, originPanY: viewport.panY };
      setCursor("grabbing");
      return;
    }
    onSelect(null);
  }

  function handlePointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (g.kind === "none") return;

    if (g.kind === "pan") {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / (canvasWidth / viewport.zoom);
      setViewport({
        ...viewport,
        panX: g.originPanX - (e.clientX - g.startX) / scale,
        panY: g.originPanY - (e.clientY - g.startY) / scale,
      });
      return;
    }

    const p = toLayout(e.clientX, e.clientY);

    if (g.kind === "drag") {
      const dx = p.x - g.startX;
      const dy = p.y - g.startY;
      onPreview((prev) =>
        prev.map((el) =>
          el.id === g.id
            ? { ...el, x: snap(g.originX + dx, gridSize, snapToGrid), y: snap(g.originY + dy, gridSize, snapToGrid) }
            : el
        )
      );
      return;
    }

    if (g.kind === "resize") {
      const dx = p.x - g.startX;
      const dy = p.y - g.startY;
      onPreview((prev) => prev.map((el) => (el.id === g.id ? resizeBox(el, g.handle, g.box, dx, dy, gridSize, snapToGrid) : el)));
      return;
    }

    if (g.kind === "rotate") {
      const angle = (Math.atan2(p.y - g.centerY, p.x - g.centerX) * 180) / Math.PI;
      let rotation = g.startRotation + (angle - g.startAngle);
      // Shift snaps to 15° increments — the usual way to get a clean right
      // angle without fighting the pointer.
      if (e.shiftKey) rotation = Math.round(rotation / 15) * 15;
      rotation = ((rotation % 360) + 360) % 360;
      onPreview((prev) => prev.map((el) => (el.id === g.id ? { ...el, rotation: Math.round(rotation) } : el)));
      return;
    }

    if (g.kind === "point") {
      onPreview((prev) =>
        prev.map((el) => {
          if (el.id !== g.id || !el.points) return el;
          // Points are normalized within the element's own box, so a moved
          // vertex is converted back into 0..1 space rather than absolute
          // units — that's what keeps the polygon's shape when it's resized.
          const nx = Math.min(1, Math.max(0, (p.x - el.x) / Math.max(1, el.width)));
          const ny = Math.min(1, Math.max(0, (p.y - el.y) / Math.max(1, el.height)));
          const points = el.points.map((pt, i) => (i === g.index ? { x: nx, y: ny } : pt));
          return { ...el, points };
        })
      );
    }
  }

  function handlePointerUp() {
    const g = gesture.current;
    gesture.current = { kind: "none" };
    if (g.kind === "pan") {
      setCursor(tool === "pan" ? "grab" : "default");
      return;
    }
    if (g.kind !== "none") onGestureEnd(gestureStart.current);
  }

  // The visible slice of the layout, derived from zoom and pan. Rendering via
  // viewBox (rather than a CSS transform) means SVG strokes stay crisp at any
  // zoom and hit-testing needs no coordinate correction.
  const viewW = canvasWidth / viewport.zoom;
  const viewH = canvasHeight / viewport.zoom;

  return (
    <svg
      ref={svgRef}
      viewBox={`${viewport.panX} ${viewport.panY} ${viewW} ${viewH}`}
      className="h-full w-full touch-none select-none"
      style={{ cursor: tool === "pan" ? cursor || "grab" : cursor }}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <defs>
        <pattern id="layout-grid" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse">
          <path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="#E2E5EC" strokeWidth={1} />
        </pattern>
        {/* The editor carries the same depth treatment as the customer map, so
            what an organiser arranges is what they'll see published. The
            shadow is lighter here — a heavy one competes with the selection
            handles at editing zoom. */}
        <filter id="ed-shadow" x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#2A0C16" floodOpacity="0.12" />
        </filter>
      </defs>

      <rect x={0} y={0} width={canvasWidth} height={canvasHeight} fill="#FFFFFF" />
      {gridEnabled && <rect x={0} y={0} width={canvasWidth} height={canvasHeight} fill="url(#layout-grid)" />}
      <rect x={0} y={0} width={canvasWidth} height={canvasHeight} fill="none" stroke="#CBD0DB" strokeWidth={HAIRLINE * 2} />

      {elements.map((el) => {
        const isSelected = el.id === selectedId;
        const ticket = el.ticketTypeId ? ticketById.get(el.ticketTypeId) ?? null : null;
        const palette =
          el.elementType === "STAGE"
            ? STAGE_COLORS
            : el.elementType === "MARKER" || el.elementType === "TEXT"
              ? MARKER_COLORS
              : zoneColors(el.ticketTypeId ? ticketIndex.get(el.ticketTypeId) ?? 0 : 0);

        const fill = el.displaySettings?.fill || palette.fill;
        const textColor = el.displaySettings?.textColor || palette.text;
        const unmapped = el.elementType === "TICKET_ZONE" && !el.ticketTypeId;

        const lines =
          el.elementType === "TICKET_ZONE"
            ? zoneLabelLines(el, ticket ? { name: ticket.name, price: ticket.price } : null)
            : [el.name];

        const path = shapePath(el);
        const isStage = el.elementType === "STAGE";
        const depth = isStage ? STAGE_EXTRUSION_DEPTH : EXTRUSION_DEPTH;

        return (
          <g key={el.id} transform={elementTransform(el)}>
            {el.elementType !== "TEXT" && !unmapped && (
              // Extruded side wall, matching the customer map. Skipped for an
              // unmapped zone so the dashed "needs attention" outline stays
              // the loudest thing about it.
              <path
                d={path}
                transform={`translate(0 ${depth})`}
                fill={darken(fill, isStage ? 0.4 : 0.26)}
                filter="url(#ed-shadow)"
                pointerEvents="none"
              />
            )}

            <path
              d={path}
              fill={el.elementType === "TEXT" ? "transparent" : fill}
              stroke={unmapped ? "#E24A4A" : isSelected ? "#521B2D" : palette.stroke}
              strokeWidth={isSelected ? HAIRLINE * 3 : HAIRLINE * 1.5}
              strokeLinejoin="round"
              // An unmapped ticket zone is dashed and red-edged: it's the one
              // state that blocks saving, so it should be obvious at a glance
              // which shape is holding the layout back.
              strokeDasharray={unmapped ? `${u(8)} ${u(6)}` : undefined}
              onPointerDown={(e) => handlePointerDownShape(e, el)}
              style={{ cursor: tool === "pan" ? "inherit" : "move" }}
            />

            {el.elementType !== "TEXT" && !unmapped && (
              <path d={path} fill="none" stroke={lighten(fill, 0.85)} strokeWidth={HAIRLINE} opacity={0.8} pointerEvents="none" />
            )}

            {/* Counter-rotated so a label stays horizontal on a rotated shape
                — otherwise an angled wing shows its price upside-down. */}
            <g pointerEvents="none" transform={labelCounterRotate(el)}>
              {lines.map((line, i) => (
                <text
                  key={i}
                  x={el.width / 2}
                  y={el.height / 2 + (i - (lines.length - 1) / 2) * u(20) + u(5)}
                  textAnchor="middle"
                  fill={isStage ? STAGE_COLORS.text : textColor}
                  fontSize={u(i === 0 ? (isStage ? LABEL_PX.stage : LABEL_PX.zoneTitle) : LABEL_PX.zonePrice)}
                  fontWeight={i === 0 ? 700 : 600}
                  letterSpacing={isStage ? u(2) : 0}
                  style={
                    isStage
                      ? undefined
                      : // A light halo behind the glyphs keeps the label legible
                        // even where a shape overlaps another zone.
                        { paintOrder: "stroke", stroke: lighten(fill, 0.9), strokeWidth: u(3) }
                  }
                >
                  {isStage ? line.toUpperCase() : line}
                </text>
              ))}
              {unmapped && (
                <text
                  x={el.width / 2}
                  y={el.height / 2 + u(24)}
                  textAnchor="middle"
                  fill="#D93A3A"
                  fontSize={u(LABEL_PX.badge)}
                  fontWeight={700}
                >
                  Not mapped
                </text>
              )}
            </g>

            {isSelected && (
              <>
                {/* Rotate handle, offset above the shape so it never overlaps
                    the corner resize handles. */}
                <line x1={el.width / 2} y1={0} x2={el.width / 2} y2={-u(26)} stroke="#2B57D6" strokeWidth={HAIRLINE * 1.5} />
                <circle
                  cx={el.width / 2}
                  cy={-u(26)}
                  r={u(7)}
                  fill="#FFFFFF"
                  stroke="#2B57D6"
                  strokeWidth={HAIRLINE * 2}
                  style={{ cursor: "grab" }}
                  onPointerDown={(e) => handlePointerDownRotate(e, el)}
                />

                {HANDLES.map((h) => (
                  <rect
                    key={h.key}
                    x={el.width * h.fx - HANDLE / 2}
                    y={el.height * h.fy - HANDLE / 2}
                    width={HANDLE}
                    height={HANDLE}
                    rx={u(2)}
                    fill="#FFFFFF"
                    stroke="#2B57D6"
                    strokeWidth={HAIRLINE * 2}
                    style={{ cursor: `${h.key}-resize` }}
                    onPointerDown={(e) => handlePointerDownHandle(e, el, h.key)}
                  />
                ))}

                {editingPoints &&
                  el.shapeType === "POLYGON" &&
                  el.points?.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x * el.width}
                      cy={pt.y * el.height}
                      r={u(7)}
                      fill="#2B57D6"
                      stroke="#FFFFFF"
                      strokeWidth={HAIRLINE * 2}
                      style={{ cursor: "move" }}
                      onPointerDown={(e) => handlePointerDownPoint(e, el, i)}
                    />
                  ))}
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Resize maths for one handle. Edge handles move a single axis; corners move
 *  both. Dragging past the opposite edge is clamped at MIN_SIZE rather than
 *  allowed to invert the box, because an inverted box renders inside-out and
 *  is very hard to recover from by dragging. */
function resizeBox(
  el: LayoutElement,
  handle: string,
  box: { x: number; y: number; width: number; height: number },
  dx: number,
  dy: number,
  gridSize: number,
  snapToGrid: boolean
): LayoutElement {
  let { x, y, width, height } = box;

  if (handle.includes("e")) width = box.width + dx;
  if (handle.includes("s")) height = box.height + dy;
  if (handle.includes("w")) {
    width = box.width - dx;
    x = box.x + dx;
  }
  if (handle.includes("n")) {
    height = box.height - dy;
    y = box.y + dy;
  }

  if (width < MIN_SIZE) {
    if (handle.includes("w")) x = box.x + box.width - MIN_SIZE;
    width = MIN_SIZE;
  }
  if (height < MIN_SIZE) {
    if (handle.includes("n")) y = box.y + box.height - MIN_SIZE;
    height = MIN_SIZE;
  }

  return {
    ...el,
    x: snap(x, gridSize, snapToGrid),
    y: snap(y, gridSize, snapToGrid),
    width: Math.max(MIN_SIZE, snap(width, gridSize, snapToGrid)),
    height: Math.max(MIN_SIZE, snap(height, gridSize, snapToGrid)),
  };
}
