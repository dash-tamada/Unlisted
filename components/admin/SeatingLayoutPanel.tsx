"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LayoutGrid,
  Square,
  Circle,
  Triangle,
  Spline,
  PenTool,
  Type as TypeIcon,
  Theater,
  MousePointer2,
  Hand,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Trash2,
  Copy,
  ChevronUp,
  ChevronDown,
  AlertCircle,
  Info,
  MapPin,
  Upload,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";
import { SchemaOutOfDateNotice } from "@/components/admin/SchemaOutOfDateNotice";
import { cn } from "@/lib/cn";
import {
  MARKER_KINDS,
  MARKER_LABELS,
  elementsBounds,
  validateLayout,
  type ElementType,
  type LayoutElement,
  type MarkerKind,
  type ShapeType,
} from "@/lib/layout-shapes";
import { detectColorRegions } from "@/lib/layout-detect";
import { LayoutCanvas, type TicketTypeOption } from "./layout-editor/LayoutCanvas";
import { useLayoutEditor } from "./layout-editor/useLayoutEditor";

/**
 * Seating Layout (Optional) — the venue map builder, shown inside the Tickets
 * tab beneath the existing ticket types.
 *
 * Optional in the strongest sense: while the toggle is off, this renders a
 * single row and nothing else in the app reads layout data. The existing
 * ticket creation, phases, group packages and checkout are untouched.
 */

const SHAPE_TOOLS: { shapeType: ShapeType; label: string; icon: typeof Square }[] = [
  { shapeType: "RECTANGLE", label: "Rectangle", icon: Square },
  { shapeType: "CIRCLE", label: "Circle", icon: Circle },
  { shapeType: "TRIANGLE", label: "Triangle", icon: Triangle },
  { shapeType: "ARC", label: "Curve", icon: Spline },
  { shapeType: "L_SHAPE", label: "L-Shape", icon: LayoutGrid },
  { shapeType: "POLYGON", label: "Custom", icon: PenTool },
];

type GateOption = { id: string; name: string; code: string };

export function SeatingLayoutPanel({ campaignId }: { campaignId: string }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [ticketTypes, setTicketTypes] = useState<TicketTypeOption[]>([]);
  const [gates, setGates] = useState<GateOption[]>([]);

  const [canvasWidth, setCanvasWidth] = useState(1200);
  const [canvasHeight, setCanvasHeight] = useState(800);
  const [gridEnabled, setGridEnabled] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [gridSize] = useState(20);

  const [tool, setTool] = useState<"select" | "pan">("select");
  const [sidePanel, setSidePanel] = useState<"tools" | "tickets">("tools");
  const [editingPoints, setEditingPoints] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // "Upload a custom layout" — detects flat-colored zones from an admin's
  // reference image, entirely client-side (see lib/layout-detect.ts).
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [detectMessage, setDetectMessage] = useState<string | null>(null);

  const editor = useLayoutEditor([]);
  const { elements, selected, selectedId, setSelectedId, viewport, setViewport } = editor;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/layout`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setLoadError(data?.error || `Could not load the seating layout (HTTP ${res.status}).`);
        return;
      }
      setTicketTypes(data.ticketTypes || []);
      setGates(data.gates || []);
      if (data.layout) {
        setEnabled(data.layout.enabled);
        setCanvasWidth(data.layout.canvasWidth);
        setCanvasHeight(data.layout.canvasHeight);
        setGridEnabled(data.layout.gridEnabled);
        setSnapToGrid(data.layout.snapToGrid);
        editor.resetHistory(data.layout.elements || []);
      } else {
        editor.resetHistory([]);
      }
    } catch {
      setLoadError("Could not load the seating layout — check your connection and try again.");
    } finally {
      setLoading(false);
    }
    // editor identity is stable enough for this one-shot load; re-running on
    // every editor render would refetch continuously.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  useEffect(() => {
    load();
  }, [load]);

  const issues = useMemo(
    () => validateLayout(elements, ticketTypes.map((t) => t.id)),
    [elements, ticketTypes]
  );

  async function persist(nextEnabled: boolean) {
    setSaveError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/layout`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: nextEnabled,
          canvasWidth,
          canvasHeight,
          gridEnabled,
          snapToGrid,
          gridSize,
          elements,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Could not save the layout.");
        return false;
      }
      if (data.layout) editor.resetHistory(data.layout.elements || []);
      setEnabled(nextEnabled);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch {
      setSaveError("Could not save the layout — check your connection and try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  /** Toggling the feature persists immediately, rather than waiting for Save.
   *  Turning it OFF must take effect on the storefront right away — an admin
   *  switching it off is usually reacting to something being wrong, and
   *  making that wait behind a second click would be the wrong default. */
  async function handleToggle(next: boolean) {
    if (!next) {
      await persist(false);
      return;
    }
    setEnabled(true);
  }

  function addShape(shapeType: ShapeType, elementType: ElementType = "TICKET_ZONE", markerKind: MarkerKind | null = null) {
    editor.addElement({ elementType, shapeType, markerKind, canvasWidth, canvasHeight });
  }

  // Images are downscaled before analysis — this caps flood-fill work to a
  // fraction of a second even for a multi-megapixel phone photo, and keeps
  // memory bounded regardless of what the admin uploads.
  const MAX_ANALYSIS_DIM = 900;

  /** Reads an uploaded venue diagram, detects its flat-colored zones in the
   *  browser (lib/layout-detect.ts), and adds one TICKET_ZONE per detected
   *  region — colored to match the source image exactly — as a single undo
   *  step. Each zone is a POLYGON tracing the region's actual pixel boundary
   *  when detection could trace one (curved/wedge-shaped zones need this —
   *  a bounding box would badly overlap its neighbours), falling back to a
   *  plain RECTANGLE only for degenerate/tiny regions. The `points` array is
   *  already normalized 0..1 within the zone's own box (same convention as
   *  every other POLYGON element), so it needs no rescaling here even though
   *  x/y/width/height are rescaled to fit the canvas. The admin then maps
   *  each zone to a ticket type with the existing Properties panel, same as
   *  any manually-drawn zone. */
  async function handleUploadReference(file: File) {
    setDetectError(null);
    setDetectMessage(null);
    setDetecting(true);
    try {
      const objectUrl = URL.createObjectURL(file);
      let img: HTMLImageElement;
      try {
        img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Could not read that image file."));
          el.src = objectUrl;
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }

      const scale = Math.min(1, MAX_ANALYSIS_DIM / Math.max(img.naturalWidth, img.naturalHeight));
      const imgW = Math.max(1, Math.round(img.naturalWidth * scale));
      const imgH = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = imgW;
      canvas.height = imgH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Your browser doesn't support image analysis.");
      ctx.drawImage(img, 0, 0, imgW, imgH);
      const imageData = ctx.getImageData(0, 0, imgW, imgH);

      const zones = detectColorRegions(imageData);
      if (zones.length === 0) {
        setDetectError(
          "Couldn't find distinct colored zones in that image. It works best with a diagram that has solid, clearly separated color blocks — try that, or add shapes manually instead."
        );
        return;
      }

      // An empty canvas adopts the image's own pixel dimensions 1:1, so
      // detected coordinates need no rescaling. A canvas that already has
      // shapes keeps its own size, and detected zones are fitted inside it
      // instead (preserving the image's aspect ratio, centred).
      const startedEmpty = elements.length === 0;
      const fitScale = startedEmpty ? 1 : Math.min(canvasWidth / imgW, canvasHeight / imgH);
      const offsetX = startedEmpty ? 0 : (canvasWidth - imgW * fitScale) / 2;
      const offsetY = startedEmpty ? 0 : (canvasHeight - imgH * fitScale) / 2;

      const newElements: LayoutElement[] = zones.map((z, i) => {
        const usePolygon = !!z.points && z.points.length >= 3;
        return {
          id: `detected-${Date.now().toString(36)}-${i}`,
          elementType: "TICKET_ZONE",
          shapeType: usePolygon ? "POLYGON" : "RECTANGLE",
          name: `Zone ${i + 1}`,
          x: Math.round(z.x * fitScale + offsetX),
          y: Math.round(z.y * fitScale + offsetY),
          width: Math.max(24, Math.round(z.width * fitScale)),
          height: Math.max(24, Math.round(z.height * fitScale)),
          rotation: 0,
          zIndex: 0,
          ticketTypeId: null,
          gateId: null,
          markerKind: null,
          // Already normalized 0..1 within the zone's own box — no rescaling
          // needed even though x/y/width/height above are scaled to fit.
          points: usePolygon ? z.points!.map((p) => ({ x: p.x, y: p.y })) : null,
          displaySettings: { fill: z.fill, showName: true, showPrice: true },
        };
      });

      if (startedEmpty) {
        setCanvasWidth(imgW);
        setCanvasHeight(imgH);
      }
      editor.commit((prev) => [...prev, ...newElements]);
      setSidePanel("tickets");
      setDetectMessage(
        `Detected ${newElements.length} zone${newElements.length !== 1 ? "s" : ""} — map each to a ticket type on the right, then rename or adjust as needed.`
      );
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : "Could not read that image.");
    } finally {
      setDetecting(false);
    }
  }

  function fitToScreen() {
    const bounds = elementsBounds(elements);
    if (!bounds) {
      setViewport({ zoom: 1, panX: 0, panY: 0 });
      return;
    }
    const pad = 60;
    const zoom = Math.min(
      canvasWidth / (bounds.width + pad * 2),
      canvasHeight / (bounds.height + pad * 2),
      2.5
    );
    setViewport({
      zoom: Math.max(0.2, zoom),
      panX: bounds.x - pad,
      panY: bounds.y - pad,
    });
  }

  function setZoom(next: number) {
    setViewport({ ...viewport, zoom: Math.min(3, Math.max(0.2, Number(next.toFixed(2)))) });
  }

  if (loading) {
    return (
      <div className="rounded-xl2 border border-mist-200 bg-white p-6 text-sm text-ink-500">Loading seating layout…</div>
    );
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white">
      {/* ------------------------------------------------------- header row */}
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <LayoutGrid className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-ink-900">
              Seating Layout <span className="text-xs font-normal text-ink-500">(Optional)</span>
            </h3>
            <p className="text-xs text-ink-500">Design your venue layout and map each zone to a ticket type.</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-ink-600">Enable Layout</span>
          <Toggle checked={enabled} onChange={handleToggle} disabled={saving} label="Enable seating layout" />
        </div>
      </div>

      {loadError && (
        <div className="px-5 pb-5">
          <SchemaOutOfDateNotice message={loadError} onRetry={load} />
        </div>
      )}

      {!enabled ? (
        <div className="border-t border-mist-200 px-5 py-4 text-xs text-ink-500">
          Tickets are sold from the standard list. Turn this on to show customers a visual venue map they can pick zones from.
        </div>
      ) : (
        <div className="border-t border-mist-200">
          <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
            {/* ------------------------------------------------ left panel */}
            <div className="w-full shrink-0 lg:w-64">
              <div className="flex rounded-xl border border-mist-200 p-1">
                {(["tools", "tickets"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setSidePanel(k)}
                    className={cn(
                      "flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                      sidePanel === k ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-mist-50"
                    )}
                  >
                    {k === "tools" ? "Tools" : "Ticket Types"}
                  </button>
                ))}
              </div>

              {sidePanel === "tools" ? (
                <>
                  <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Custom Layout</p>
                  <label
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-mist-300 px-3 py-4 text-center text-[11px] font-medium text-ink-600 transition-colors hover:border-brand-300 hover:bg-brand-50",
                      detecting && "pointer-events-none opacity-60"
                    )}
                  >
                    <Upload className="h-4.5 w-4.5" />
                    {detecting ? "Detecting zones…" : "Upload a venue layout image"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={detecting}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = ""; // lets the same file be re-picked after a failed detect
                        if (file) handleUploadReference(file);
                      }}
                    />
                  </label>
                  <p className="mt-1.5 text-[10px] text-ink-500">
                    Works best with a diagram that has solid, distinct color blocks per zone — each one is detected automatically, colored
                    to match, and ready to map to a ticket type.
                  </p>
                  {detectError && <p className="mt-1.5 text-[11px] text-danger">{detectError}</p>}
                  {detectMessage && <p className="mt-1.5 text-[11px] text-success">{detectMessage}</p>}

                  <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Add Shape</p>
                  <div className="grid grid-cols-3 gap-2">
                    {SHAPE_TOOLS.map((t) => (
                      <button
                        key={t.shapeType}
                        onClick={() => addShape(t.shapeType)}
                        className="flex flex-col items-center gap-1.5 rounded-xl border border-mist-200 px-2 py-3 text-[11px] text-ink-600 transition-colors hover:border-brand-300 hover:bg-brand-50"
                      >
                        <t.icon className="h-4 w-4" />
                        {t.label}
                      </button>
                    ))}
                    <button
                      onClick={() => addShape("RECTANGLE", "TEXT")}
                      className="flex flex-col items-center gap-1.5 rounded-xl border border-mist-200 px-2 py-3 text-[11px] text-ink-600 transition-colors hover:border-brand-300 hover:bg-brand-50"
                    >
                      <TypeIcon className="h-4 w-4" />
                      Text Label
                    </button>
                    <button
                      onClick={() => addShape("RECTANGLE", "STAGE")}
                      className="flex flex-col items-center gap-1.5 rounded-xl border border-mist-200 px-2 py-3 text-[11px] text-ink-600 transition-colors hover:border-brand-300 hover:bg-brand-50"
                    >
                      <Theater className="h-4 w-4" />
                      Stage
                    </button>
                  </div>

                  <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Venue Markers</p>
                  <div className="flex flex-wrap gap-1.5">
                    {MARKER_KINDS.map((kind) => (
                      <button
                        key={kind}
                        onClick={() => addShape("RECTANGLE", "MARKER", kind)}
                        className="rounded-full border border-mist-200 px-2.5 py-1 text-[11px] text-ink-600 transition-colors hover:border-brand-300 hover:bg-brand-50"
                      >
                        {MARKER_LABELS[kind]}
                      </button>
                    ))}
                  </div>

                  <div className="mt-5 rounded-xl border border-mist-200 p-3.5">
                    <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Canvas Settings</p>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-xs text-ink-700">Grid</span>
                      <Toggle checked={gridEnabled} onChange={setGridEnabled} label="Grid" />
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-xs text-ink-700">Snap to Grid</span>
                      <Toggle checked={snapToGrid} onChange={setSnapToGrid} label="Snap to grid" />
                    </div>
                  </div>

                  <Button variant="ghost" size="sm" className="mt-3 w-full justify-center text-danger" onClick={() => setConfirmReset(true)}>
                    <Trash2 className="h-3.5 w-3.5" /> Reset Layout
                  </Button>
                </>
              ) : (
                <div className="mt-4 space-y-2">
                  {ticketTypes.length === 0 ? (
                    <p className="rounded-xl bg-mist-50 px-3 py-4 text-center text-xs text-ink-500">
                      No ticket types yet — add them above first.
                    </p>
                  ) : (
                    ticketTypes.map((t) => {
                      const mapped = elements.filter((e) => e.ticketTypeId === t.id).length;
                      return (
                        <div key={t.id} className="rounded-xl border border-mist-200 px-3 py-2.5">
                          <p className="text-sm font-medium text-ink-900">{t.name}</p>
                          <p className="mt-0.5 text-[11px] text-ink-500">
                            {t.price != null ? `₹${t.price.toLocaleString("en-IN")} · ` : ""}
                            {mapped === 0 ? "Not on the map" : `${mapped} zone${mapped !== 1 ? "s" : ""}`}
                          </p>
                        </div>
                      );
                    })
                  )}
                  <p className="pt-1 text-[11px] text-ink-500">
                    One ticket type can cover several zones — map both wings to VIP and they&apos;ll share its inventory.
                  </p>
                </div>
              )}
            </div>

            {/* ---------------------------------------------------- canvas */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border border-mist-200 bg-mist-50 px-3 py-2">
                <div className="flex items-center gap-1">
                  <ToolbarButton active={tool === "select"} onClick={() => setTool("select")} label="Select">
                    <MousePointer2 className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton active={tool === "pan"} onClick={() => setTool("pan")} label="Pan">
                    <Hand className="h-4 w-4" />
                  </ToolbarButton>
                  <span className="mx-1 h-5 w-px bg-mist-300" />
                  <ToolbarButton onClick={editor.undo} disabled={!editor.canUndo} label="Undo">
                    <Undo2 className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton onClick={editor.redo} disabled={!editor.canRedo} label="Redo">
                    <Redo2 className="h-4 w-4" />
                  </ToolbarButton>
                  <span className="mx-1 h-5 w-px bg-mist-300" />
                  <ToolbarButton onClick={() => setZoom(viewport.zoom - 0.15)} label="Zoom out">
                    <ZoomOut className="h-4 w-4" />
                  </ToolbarButton>
                  <span className="min-w-[46px] text-center text-xs font-medium text-ink-700">{Math.round(viewport.zoom * 100)}%</span>
                  <ToolbarButton onClick={() => setZoom(viewport.zoom + 0.15)} label="Zoom in">
                    <ZoomIn className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton onClick={fitToScreen} label="Fit to screen">
                    <Maximize2 className="h-4 w-4" />
                  </ToolbarButton>
                </div>

                {selected && (
                  <div className="flex items-center gap-1">
                    <ToolbarButton onClick={() => editor.moveLayer(selected.id, "backward")} label="Send backward">
                      <ChevronDown className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton onClick={() => editor.moveLayer(selected.id, "forward")} label="Bring forward">
                      <ChevronUp className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton onClick={() => editor.duplicateElement(selected.id)} label="Duplicate">
                      <Copy className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton onClick={() => editor.deleteElement(selected.id)} label="Delete" danger>
                      <Trash2 className="h-4 w-4" />
                    </ToolbarButton>
                  </div>
                )}
              </div>

              <div className="h-[600px] overflow-hidden rounded-b-xl border border-t-0 border-mist-200 bg-white">
                <LayoutCanvas
                  elements={elements}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  viewport={viewport}
                  setViewport={setViewport}
                  canvasWidth={canvasWidth}
                  canvasHeight={canvasHeight}
                  gridEnabled={gridEnabled}
                  snapToGrid={snapToGrid}
                  gridSize={gridSize}
                  tool={tool}
                  ticketTypes={ticketTypes}
                  onPreview={editor.preview}
                  onGestureEnd={editor.commitGesture}
                  editingPoints={editingPoints}
                />
              </div>

              {elements.length === 0 && (
                <p className="mt-2 text-center text-xs text-ink-500">
                  Add a shape from the left to start drawing your venue.
                </p>
              )}
            </div>

            {/* ------------------------------------------ properties panel */}
            <div className="w-full shrink-0 lg:w-64">
              {selected ? (
                <ElementProperties
                  element={selected}
                  ticketTypes={ticketTypes}
                  gates={gates}
                  onChange={(patch) => editor.updateElement(selected.id, patch)}
                  editingPoints={editingPoints}
                  setEditingPoints={setEditingPoints}
                />
              ) : (
                <div className="rounded-xl border border-mist-200 px-3.5 py-8 text-center text-xs text-ink-500">
                  Select an element to edit its properties.
                </div>
              )}
            </div>
          </div>

          {/* --------------------------------------------- validation + save */}
          <div className="border-t border-mist-200 px-5 py-4">
            {issues.length > 0 && (
              <div className="mb-3 flex items-start gap-2 rounded-xl bg-gold-400/15 px-3.5 py-3 text-xs text-ink-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                <div>
                  <p className="font-medium">Fix before this layout can go live:</p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5">
                    {issues.slice(0, 4).map((iss, i) => (
                      <li key={i}>{iss.message}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl bg-mist-50 px-3.5 py-3 text-[11px] text-ink-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Zones map to a ticket <span className="font-medium text-ink-800">type</span>, not a phase — the existing phase logic still
                decides which price is live, and inventory still comes from the ticket system. Prices shown here update automatically when
                you change them above.
              </span>
            </div>

            {saveError && <p className="mt-3 text-sm text-danger">{saveError}</p>}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {saved && <span className="mr-auto text-sm text-success">Layout saved.</span>}
              {editor.dirty && !saved && <span className="mr-auto text-xs text-ink-500">Unsaved changes</span>}
              <Button variant="secondary" onClick={load} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={() => persist(true)} loading={saving} disabled={issues.length > 0}>
                Save Layout
              </Button>
            </div>
          </div>
        </div>
      )}

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset layout?">
        <p className="text-sm text-ink-600">
          This clears every shape on the canvas. Your ticket types, phases and pricing are not affected. Nothing is saved until you press Save
          Layout.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmReset(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              editor.commit([]);
              setSelectedId(null);
              setConfirmReset(false);
            }}
          >
            Reset
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function ToolbarButton({
  children,
  onClick,
  active,
  disabled,
  label,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        "rounded-lg p-1.5 transition-colors disabled:opacity-40",
        active ? "bg-white text-ink-900 shadow-soft" : danger ? "text-ink-500 hover:bg-danger/10 hover:text-danger" : "text-ink-600 hover:bg-white"
      )}
    >
      {children}
    </button>
  );
}

function ElementProperties({
  element,
  ticketTypes,
  gates,
  onChange,
  editingPoints,
  setEditingPoints,
}: {
  element: LayoutElement;
  ticketTypes: TicketTypeOption[];
  gates: GateOption[];
  onChange: (patch: Partial<LayoutElement>) => void;
  editingPoints: boolean;
  setEditingPoints: (v: boolean) => void;
}) {
  const isZone = element.elementType === "TICKET_ZONE";
  const ds = element.displaySettings ?? {};

  return (
    <div className="space-y-3 rounded-xl border border-mist-200 p-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
        {isZone ? "Ticket Zone" : element.elementType === "STAGE" ? "Stage" : element.elementType === "MARKER" ? "Venue Marker" : "Text Label"}
      </p>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-ink-600">{isZone ? "Zone Name" : "Element Name"}</label>
        <Input value={element.name} onChange={(e) => onChange({ name: e.target.value })} className="h-9 text-sm" />
      </div>

      {isZone && (
        <div>
          <label className="mb-1 block text-[11px] font-medium text-ink-600">Map to Ticket Type</label>
          <select
            value={element.ticketTypeId ?? ""}
            onChange={(e) => onChange({ ticketTypeId: e.target.value || null })}
            className={cn(
              "h-9 w-full rounded-lg border bg-white px-2 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-400/40",
              element.ticketTypeId ? "border-mist-200" : "border-danger/50"
            )}
          >
            <option value="">Select Ticket Type</option>
            {ticketTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.price != null ? ` — ₹${t.price}` : ""}
                {t.active ? "" : " (inactive)"}
              </option>
            ))}
          </select>
        </div>
      )}

      {element.elementType === "MARKER" && (
        <>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-ink-600">Marker Type</label>
            <select
              value={element.markerKind ?? ""}
              onChange={(e) => onChange({ markerKind: (e.target.value || null) as MarkerKind | null })}
              className="h-9 w-full rounded-lg border border-mist-200 bg-white px-2 text-sm text-ink-900"
            >
              {MARKER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {MARKER_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          {gates.length > 0 && (
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-ink-600">
                <MapPin className="h-3 w-3" /> Link to Gate
              </label>
              <select
                value={element.gateId ?? ""}
                onChange={(e) => onChange({ gateId: e.target.value || null })}
                className="h-9 w-full rounded-lg border border-mist-200 bg-white px-2 text-sm text-ink-900"
              >
                <option value="">None</option>
                {gates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-ink-500">Reuses a gate from the Gates tab instead of creating a new one.</p>
            </div>
          )}
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Width" value={element.width} onChange={(v) => onChange({ width: Math.max(24, v) })} />
        <NumberField label="Height" value={element.height} onChange={(v) => onChange({ height: Math.max(24, v) })} />
        <NumberField label="X" value={element.x} onChange={(v) => onChange({ x: v })} />
        <NumberField label="Y" value={element.y} onChange={(v) => onChange({ y: v })} />
        <NumberField label="Rotation" value={element.rotation} onChange={(v) => onChange({ rotation: ((v % 360) + 360) % 360 })} />
        <div>
          <label className="mb-1 block text-[11px] font-medium text-ink-600">Shape</label>
          <p className="flex h-9 items-center text-xs text-ink-500">{element.shapeType.replace("_", " ").toLowerCase()}</p>
        </div>
      </div>

      {element.shapeType === "POLYGON" && (
        <div className="flex items-center justify-between rounded-lg bg-mist-50 px-3 py-2">
          <span className="text-[11px] text-ink-700">Edit points</span>
          <Toggle checked={editingPoints} onChange={setEditingPoints} label="Edit polygon points" />
        </div>
      )}

      {isZone && (
        <>
          <div className="flex items-center justify-between py-1">
            <span className="text-[11px] text-ink-700">Display Ticket Name</span>
            <Toggle
              checked={ds.showName !== false}
              onChange={(v) => onChange({ displaySettings: { ...ds, showName: v } })}
              label="Display ticket name"
            />
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-[11px] text-ink-700">Display Price</span>
            <Toggle
              checked={ds.showPrice !== false}
              onChange={(v) => onChange({ displaySettings: { ...ds, showPrice: v } })}
              label="Display price"
            />
          </div>
        </>
      )}
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-medium text-ink-600">{label}</label>
      <Input
        type="number"
        value={Math.round(value)}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        className="h-9 text-sm"
      />
    </div>
  );
}
