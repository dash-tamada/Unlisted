"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { LABEL_PX, scaleToUnits } from "@/lib/layout-shapes";
import { useSvgScale } from "@/lib/use-svg-scale";
import { cn } from "@/lib/cn";
import {
  EXTRUSION_DEPTH,
  MARKER_COLORS,
  SOLD_OUT_COLORS,
  STAGE_COLORS,
  STAGE_EXTRUSION_DEPTH,
  UPCOMING_COLORS,
  darken,
  elementTransform,
  elementsBounds,
  labelCounterRotate,
  lighten,
  shapePath,
  zoneColors,
  zoneLabelLines,
  type LayoutElement,
} from "@/lib/layout-shapes";

/**
 * The customer-facing venue map.
 *
 * Renders the same structured layout the admin drew, using the same shape
 * geometry — so what the organiser arranged is exactly what the buyer sees.
 *
 * ---------------------------------------------------------------------------
 * Depth
 * ---------------------------------------------------------------------------
 * Each zone is drawn twice: an extruded "side wall" in a darkened shade of
 * its own fill, offset downward, then the top face over it. That reads as a
 * raised block lit from above without any 3D machinery — no perspective
 * transform, no isometric projection, no WebGL.
 *
 * Keeping the geometry flat is a deliberate constraint, not a shortcut. A
 * perspective projection would mean the shape a customer taps is no longer
 * the rectangle the admin positioned, so hit areas, labels and the editor
 * preview would all need separate corrections. Depth here is pure paint: the
 * coordinates are untouched, so a tap lands exactly where it looks.
 *
 * Availability is NOT stored on the layout. Sold-out and not-yet-on-sale are
 * derived from the `tickets` prop — the same live data driving the ticket
 * list — so a zone cannot claim a ticket is buyable when the list disagrees.
 */

export type VenueMapTicket = {
  id: string;
  name: string;
  price: number | null;
  soldOut: boolean;
  onSale: boolean;
  // Configured (so it belongs on the map at all) but its sale window hasn't
  // opened yet — distinct from soldOut, which means its window opened and
  // closed. Both leave `onSale` false, but they read very differently to a
  // customer, so this is tracked explicitly rather than inferred.
  upcoming: boolean;
};

export function VenueMap({
  layout,
  tickets,
  selectedTicketTypeId,
  onSelectTicketType,
  fillHeight = false,
}: {
  layout: { canvasWidth: number; canvasHeight: number; elements: LayoutElement[] };
  tickets: VenueMapTicket[];
  selectedTicketTypeId: string | null;
  onSelectTicketType: (ticketTypeId: string) => void;
  // Split-screen ticket selection (seat layout on the left, pricing on the
  // right — see NativeTicketCheckout) gives this component a real column to
  // work with instead of a fixed-aspect box. `fillHeight` makes the map's
  // own box grow to fill whatever height that column ends up being (matched
  // to the pricing panel next to it via CSS grid) so the seating chart reads
  // at the size the window actually gives it. The SVG viewBox already scales
  // its contents to whatever box it's rendered into — this only changes the
  // box itself, never a CSS zoom/scale transform on the map's content.
  fillHeight?: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  const ticketById = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets]);
  const ticketIndex = useMemo(() => new Map(tickets.map((t, i) => [t.id, i])), [tickets]);

  // An unmapped ticket zone is a half-finished shape the organiser hasn't
  // pointed at a ticket yet. It's meaningless to a customer — not buyable,
  // no name, no price — so it's dropped rather than rendered as an empty
  // coloured box they might try to tap.
  const visible = useMemo(
    () => layout.elements.filter((el) => el.elementType !== "TICKET_ZONE" || (el.ticketTypeId && ticketById.has(el.ticketTypeId))),
    [layout.elements, ticketById]
  );

  // Frame the drawn elements rather than the whole canvas, so a map drawn in
  // one corner still fills the viewport. The extra bottom padding leaves room
  // for the extrusion, which sits below each shape's own bounds.
  const base = useMemo(() => {
    const bounds = elementsBounds(visible);
    const pad = 44;
    if (!bounds) return { x: 0, y: 0, width: layout.canvasWidth, height: layout.canvasHeight };
    return {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2 + STAGE_EXTRUSION_DEPTH,
    };
  }, [visible, layout.canvasWidth, layout.canvasHeight]);

  const viewBox = `${base.x + pan.x} ${base.y + pan.y} ${base.width / zoom} ${base.height / zoom}`;

  // Sizes below are given in SCREEN PIXELS and converted through this, so a
  // label stays legible whether the map is a phone-width card or a
  // full-width desktop panel. Expressing them in layout units instead makes
  // text shrink with the canvas — which is what made the first version
  // unreadable at ~5px.
  const { ref: svgRef, unitsPerPixel } = useSvgScale(base.width / zoom);
  const u = (px: number) => scaleToUnits(px, unitsPerPixel);
  const HAIRLINE = u(1);

  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    if (e.isPrimary === false) return;
    drag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scale = rect.width / (base.width / zoom);
    setPan({
      x: drag.current.panX - (e.clientX - drag.current.x) / scale,
      y: drag.current.panY - (e.clientY - drag.current.y) / scale,
    });
  }

  function onPointerUp() {
    drag.current = null;
  }

  function onTouchStart(e: React.TouchEvent) {
    if (e.touches.length !== 2) return;
    const [a, b] = [e.touches[0], e.touches[1]];
    pinch.current = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom };
  }

  function onTouchMove(e: React.TouchEvent) {
    if (e.touches.length !== 2 || !pinch.current) return;
    const [a, b] = [e.touches[0], e.touches[1]];
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    setZoom(Math.min(4, Math.max(0.5, (pinch.current.zoom * distance) / Math.max(1, pinch.current.distance))));
  }

  function onTouchEnd() {
    pinch.current = null;
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-glass-stroke bg-surface-container shadow-soft",
        // Only switches to a flex column at the lg breakpoint, where
        // NativeTicketCheckout actually splits into the two-column layout
        // (CSS grid stretches this element to match the pricing panel's
        // height). Below lg the map still renders inline, single-column,
        // with the original fixed-aspect box — so this never asks a
        // height:auto container for a percentage/flex-basis height it
        // can't resolve.
        fillHeight && "lg:flex lg:flex-col"
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-glass-stroke bg-surface-container-high px-3.5 py-2.5">
        <p className="text-xs font-semibold text-on-surface">Tap a zone to pick your tickets</p>
        <div className="flex items-center gap-1">
          <MapButton onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} label="Zoom out">
            <Minus className="h-3.5 w-3.5" />
          </MapButton>
          <MapButton onClick={() => setZoom((z) => Math.min(4, z + 0.25))} label="Zoom in">
            <Plus className="h-3.5 w-3.5" />
          </MapButton>
          <MapButton onClick={reset} label="Fit to screen">
            <Maximize2 className="h-3.5 w-3.5" />
          </MapButton>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={viewBox}
        className={cn(
          "w-full touch-none",
          // Below lg: identical to the non-split map (fixed aspect box).
          // At lg+ when split: the aspect ratio is dropped and the SVG
          // instead grows to fill whatever height the flex column above
          // gives it — i.e. whatever the pricing panel next to it, and
          // ultimately the window, leaves available. The viewBox math
          // above (`base`/`zoom`) already fits the drawn elements into
          // whatever box this resolves to; nothing here ever scales the
          // content with a CSS zoom/transform.
          fillHeight ? "aspect-[4/3] sm:aspect-[16/9] lg:aspect-auto lg:min-h-0 lg:flex-1" : "aspect-[4/3] sm:aspect-[16/9]"
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        role="img"
        aria-label="Venue seating map"
      >
        <defs>
          {/* One shared soft shadow rather than a filter per element — filters
              are the expensive part of SVG rendering, and a venue can carry a
              few dozen zones. */}
          <filter id="vm-shadow" x="-30%" y="-30%" width="160%" height="180%">
            <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#2A0C16" floodOpacity="0.14" />
          </filter>
          <filter id="vm-stage-glow" x="-45%" y="-45%" width="190%" height="200%">
            <feDropShadow dx="0" dy="6" stdDeviation="10" floodColor="#2A0C16" floodOpacity="0.3" />
          </filter>

          {/* Floor wash — grounds the whole map so the raised zones read as
              sitting on something rather than floating on white. */}
          <linearGradient id="vm-floor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F1F3F7" />
          </linearGradient>

          {/* Per-zone top-face gradients, keyed by palette index so a zone's
              gradient is stable across renders. */}
          {tickets.map((t, i) => {
            const c = zoneColors(i);
            return (
              <linearGradient key={t.id} id={`vm-face-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={lighten(c.fill, 0.55)} />
                <stop offset="100%" stopColor={c.fill} />
              </linearGradient>
            );
          })}

          <linearGradient id="vm-stage-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lighten(STAGE_COLORS.fill, 0.22)} />
            <stop offset="100%" stopColor={STAGE_COLORS.fill} />
          </linearGradient>

          <linearGradient id="vm-marker-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={MARKER_COLORS.fill} />
          </linearGradient>

          {/* Unavailable zones read RED, not grey. A greyed-out block looks
              like scenery and gets skipped over; the point is to tell someone
              scanning the map that this specific area is gone. */}
          <linearGradient id="vm-soldout-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FDF1F1" />
            <stop offset="100%" stopColor={SOLD_OUT_COLORS.fill} />
          </linearGradient>

          {/* Not-yet-on-sale zones read BLUE — still tappable to preview
              when they open, so this needs to look "later", not "gone". */}
          <linearGradient id="vm-upcoming-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lighten(UPCOMING_COLORS.fill, 0.5)} />
            <stop offset="100%" stopColor={UPCOMING_COLORS.fill} />
          </linearGradient>
        </defs>

        <rect x={base.x - 400} y={base.y - 400} width={base.width + 800} height={base.height + 800} fill="url(#vm-floor)" />

        {visible.map((el) => {
          const ticket = el.ticketTypeId ? ticketById.get(el.ticketTypeId) ?? null : null;
          const isZone = el.elementType === "TICKET_ZONE" && !!ticket;
          const isSelected = isZone && el.ticketTypeId === selectedTicketTypeId;
          // Two different reasons a zone can't be bought right now, kept
          // distinct rather than lumped into one "unavailable": a sold-out
          // zone is gone for good, an upcoming one just hasn't opened. Only
          // sold-out actually blocks interaction — an upcoming zone stays
          // tappable so a customer can select it and see when it opens,
          // exactly like the ticket-type buttons below the map already let
          // them do.
          const isSoldOut = isZone && ticket!.soldOut;
          const isUpcoming = isZone && ticket!.upcoming;
          const hasBadge = isSoldOut || isUpcoming;
          const isStage = el.elementType === "STAGE";

          const paletteIndex = el.ticketTypeId ? ticketIndex.get(el.ticketTypeId) ?? 0 : 0;
          const palette = isStage ? STAGE_COLORS : el.elementType === "TICKET_ZONE" ? zoneColors(paletteIndex) : MARKER_COLORS;

          const customFill = el.displaySettings?.fill;
          // A sold-out or upcoming zone ignores any custom fill an admin
          // chose — that signal has to win, or a bright custom colour would
          // keep reading as "available now" to someone glancing at the map.
          const baseFill = isSoldOut
            ? SOLD_OUT_COLORS.fill
            : isUpcoming
              ? UPCOMING_COLORS.fill
              : customFill || palette.fill;
          const faceFill = isSoldOut
            ? "url(#vm-soldout-face)"
            : isUpcoming
              ? "url(#vm-upcoming-face)"
              : customFill
                ? customFill
                : isStage
                  ? "url(#vm-stage-face)"
                  : el.elementType === "TICKET_ZONE"
                    ? `url(#vm-face-${paletteIndex % 6})`
                    : "url(#vm-marker-face)";

          const depth = isStage ? STAGE_EXTRUSION_DEPTH : EXTRUSION_DEPTH;
          const wallFill = darken(baseFill, isSoldOut || isUpcoming ? 0.22 : isStage ? 0.4 : 0.26);
          const stroke = isSoldOut
            ? SOLD_OUT_COLORS.stroke
            : isUpcoming
              ? UPCOMING_COLORS.stroke
              : isSelected
                ? "#521b2d"
                : darken(palette.stroke, isStage ? 0.2 : 0);
          const textColor = isSoldOut
            ? SOLD_OUT_COLORS.text
            : isUpcoming
              ? UPCOMING_COLORS.text
              : isStage
                ? STAGE_COLORS.text
                : el.displaySettings?.textColor || palette.text;

          const lines = isZone
            ? // A sold-out zone drops the price line — showing "₹1,499"
              // directly above a SOLD OUT badge reads as an offer, and it's
              // the wrong thing to lead with when the answer is "you can't
              // buy this". An upcoming zone keeps its price line (when the
              // organiser has chosen to reveal upcoming pricing) since
              // there's nothing misleading about previewing what it'll cost.
              zoneLabelLines(el, { name: ticket!.name, price: isSoldOut ? null : ticket!.price })
            : isStage
              ? [el.name.toUpperCase()]
              : [el.name];

          const path = shapePath(el);
          const interactive = isZone && !isSoldOut;

          return (
            <g
              key={el.id}
              transform={elementTransform(el)}
              onClick={() => {
                if (interactive && el.ticketTypeId) onSelectTicketType(el.ticketTypeId);
              }}
              // The browser's default focus ring is drawn around an element's
              // axis-aligned BOUNDING BOX, so on a rotated zone it appears as
              // a big skewed rectangle floating around the shape — visible on
              // every mouse click, which looks broken. Suppressed here and
              // replaced by the focus-visible outline path below, which
              // traces the shape itself and only appears for keyboard users.
              className="group [outline:none] focus:[outline:none]"
              style={{ cursor: interactive ? "pointer" : "default", outline: "none" }}
              tabIndex={interactive ? 0 : undefined}
              role={interactive ? "button" : undefined}
              aria-label={
                isZone
                  ? `${ticket!.name}${ticket!.price != null ? `, ₹${ticket!.price}` : ""}${
                      isSoldOut ? ", sold out" : isUpcoming ? ", not yet on sale" : ""
                    }`
                  : undefined
              }
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && interactive && el.ticketTypeId) {
                  e.preventDefault();
                  onSelectTicketType(el.ticketTypeId);
                }
              }}
            >
              {/* The extruded side wall stays PUT while the face moves. That's
                  what makes hover and press read as a physical button: on
                  hover the face rises and exposes more wall (taller block);
                  on press it sinks and the wall shortens. Lifting both
                  together would just slide the whole shape around. */}
              {el.elementType !== "TEXT" && (
                <path
                  d={path}
                  transform={`translate(0 ${depth})`}
                  fill={wallFill}
                  filter={isStage ? "url(#vm-stage-glow)" : "url(#vm-shadow)"}
                  pointerEvents="none"
                />
              )}

              <g
                className={
                  interactive
                    ? "transition-transform duration-150 ease-out group-hover:-translate-y-[4px] group-active:translate-y-[2px] group-focus-visible:-translate-y-[4px]"
                    : undefined
                }
              >
                {el.elementType !== "TEXT" && (
                  <>
                    <path d={path} fill={faceFill} stroke={stroke} strokeWidth={HAIRLINE * (isSelected ? 3.5 : 1.5)} strokeLinejoin="round" />

                    {/* Top highlight: the same path clipped to its upper half
                        would need a clipPath per shape, so a low-opacity white
                        stroke does the job — a lit top edge at a fraction of
                        the render cost. */}
                    {!hasBadge && (
                      <path d={path} fill="none" stroke={lighten(baseFill, 0.85)} strokeWidth={HAIRLINE} opacity={0.85} />
                    )}

                    {/* Hover sheen — brightens the face without needing a
                        second gradient per zone. */}
                    {interactive && (
                      <path
                        d={path}
                        fill="#FFFFFF"
                        pointerEvents="none"
                        className="opacity-0 transition-opacity duration-150 group-hover:opacity-30"
                      />
                    )}

                    {/* Selected ring, sitting just outside the face so it
                        reads as a halo rather than thickening the border. */}
                    {isSelected && (
                      <path d={path} fill="none" stroke="#521b2d" strokeWidth={HAIRLINE * 9} opacity={0.18} pointerEvents="none" />
                    )}

                    {/* Keyboard focus indicator, replacing the suppressed
                        default. It traces the zone's real outline rather than
                        its bounding box, and `focus-visible` means it appears
                        for tab navigation but never for a mouse click. */}
                    {interactive && (
                      <path
                        d={path}
                        fill="none"
                        stroke="#2A0C16"
                        strokeWidth={HAIRLINE * 2.5}
                        strokeDasharray={`${u(6)} ${u(5)}`}
                        pointerEvents="none"
                        className="opacity-0 transition-opacity group-focus-visible:opacity-100"
                      />
                    )}
                  </>
                )}

                {/* Labels are counter-rotated so they stay horizontal however
                    the shape is angled — without this a rotated side wing
                    renders its price upside-down. */}
                <g pointerEvents="none" transform={labelCounterRotate(el)}>
                {lines.map((line, i) => (
                  <text
                    key={i}
                    x={el.width / 2}
                    y={el.height / 2 + (i - (lines.length - 1) / 2) * u(21) + (hasBadge ? -u(6) : u(6))}
                    textAnchor="middle"
                    fill={textColor}
                    fontSize={u(i === 0 ? (isStage ? LABEL_PX.stage : LABEL_PX.zoneTitle) : LABEL_PX.zonePrice)}
                    fontWeight={i === 0 ? 700 : 600}
                    letterSpacing={isStage ? u(3) : 0}
                    style={{ paintOrder: "stroke", stroke: isStage ? "none" : lighten(baseFill, 0.95), strokeWidth: u(3) }}
                  >
                    {line}
                  </text>
                ))}

                {hasBadge && (
                  <>
                    <rect
                      x={el.width / 2 - u(42)}
                      y={el.height / 2 + u(8)}
                      width={u(84)}
                      height={u(20)}
                      rx={u(10)}
                      fill={isSoldOut ? SOLD_OUT_COLORS.stroke : UPCOMING_COLORS.stroke}
                    />
                    <text
                      x={el.width / 2}
                      y={el.height / 2 + u(22)}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={u(LABEL_PX.badge)}
                      fontWeight={700}
                      letterSpacing={u(1.2)}
                    >
                      {isSoldOut ? "SOLD OUT" : "UPCOMING"}
                    </text>
                  </>
                )}
                </g>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function MapButton({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-lg border border-glass-stroke bg-surface-container p-1.5 text-on-surface-variant shadow-soft transition-colors hover:border-primary/40 hover:text-on-surface"
    >
      {children}
    </button>
  );
}
