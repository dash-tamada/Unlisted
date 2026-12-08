"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  defaultSizeFor,
  DEFAULT_POLYGON,
  type ElementType,
  type LayoutElement,
  type MarkerKind,
  type ShapeType,
} from "@/lib/layout-shapes";

/**
 * Editor state for the venue layout builder: the element list, selection,
 * viewport (zoom/pan) and undo/redo history.
 *
 * Split out of the component so the interaction logic is readable on its own
 * and the component is left doing rendering. The history model is the part
 * worth understanding:
 *
 * A drag produces a continuous stream of pointermove events. Pushing every
 * frame onto the undo stack would make Ctrl+Z rewind one pixel at a time,
 * which is useless. So mutations come in two flavours:
 *
 *   commit(next)  — a discrete change (add, delete, re-map, drop). Pushes a
 *                   history entry.
 *   preview(next) — a mid-gesture frame. Updates what's on screen without
 *                   touching history.
 *
 * A drag is therefore: many preview() calls, then exactly one commit() on
 * pointerup, so one gesture equals one undo step.
 */

const MAX_HISTORY = 60;

export type EditorViewport = { zoom: number; panX: number; panY: number };

let uid = 0;
/** Ids for elements that exist only in the browser until Save. The server
 *  assigns real cuids on write, so these never need to be globally unique —
 *  only stable within one editing session. */
function localId(): string {
  uid += 1;
  return `new-${Date.now().toString(36)}-${uid}`;
}

export function useLayoutEditor(initial: LayoutElement[]) {
  const [elements, setElements] = useState<LayoutElement[]>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<EditorViewport>({ zoom: 1, panX: 0, panY: 0 });

  // History holds full snapshots rather than diffs. Layouts are small (capped
  // at 300 elements) and snapshots make undo/redo trivially correct, which
  // matters more here than the memory a diff model would save.
  const past = useRef<LayoutElement[][]>([]);
  const future = useRef<LayoutElement[][]>([]);
  const [historyTick, setHistoryTick] = useState(0);
  const [dirty, setDirty] = useState(false);

  const commit = useCallback((next: LayoutElement[] | ((prev: LayoutElement[]) => LayoutElement[])) => {
    setElements((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      past.current.push(prev);
      if (past.current.length > MAX_HISTORY) past.current.shift();
      // Any new action invalidates the redo branch — standard editor
      // behaviour, and the alternative (keeping it) would let redo apply an
      // edit that no longer makes sense against the current state.
      future.current = [];
      return resolved;
    });
    setDirty(true);
    setHistoryTick((t) => t + 1);
  }, []);

  /** Mid-gesture update: no history entry. */
  const preview = useCallback((next: LayoutElement[] | ((prev: LayoutElement[]) => LayoutElement[])) => {
    setElements(next);
    setDirty(true);
  }, []);

  /** Closes a gesture that used preview(), recording exactly one undo step
   *  for the whole drag. `before` is the snapshot taken when the drag began. */
  const commitGesture = useCallback((before: LayoutElement[]) => {
    past.current.push(before);
    if (past.current.length > MAX_HISTORY) past.current.shift();
    future.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const undo = useCallback(() => {
    setElements((current) => {
      const prev = past.current.pop();
      if (!prev) return current;
      future.current.push(current);
      return prev;
    });
    setDirty(true);
    setHistoryTick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    setElements((current) => {
      const next = future.current.pop();
      if (!next) return current;
      past.current.push(current);
      return next;
    });
    setDirty(true);
    setHistoryTick((t) => t + 1);
  }, []);

  const resetHistory = useCallback((to: LayoutElement[]) => {
    past.current = [];
    future.current = [];
    setElements(to);
    setSelectedId(null);
    setDirty(false);
    setHistoryTick((t) => t + 1);
  }, []);

  const canUndo = past.current.length > 0;
  const canRedo = future.current.length > 0;

  const selected = useMemo(() => elements.find((e) => e.id === selectedId) ?? null, [elements, selectedId]);

  const addElement = useCallback(
    (opts: {
      elementType: ElementType;
      shapeType: ShapeType;
      name?: string;
      markerKind?: MarkerKind | null;
      at?: { x: number; y: number };
      canvasWidth: number;
      canvasHeight: number;
    }) => {
      const size = defaultSizeFor(opts.shapeType, opts.elementType);
      // Dropped where the pointer released, or centred if the tool was
      // clicked rather than dragged.
      const x = opts.at ? opts.at.x - size.width / 2 : (opts.canvasWidth - size.width) / 2;
      const y = opts.at ? opts.at.y - size.height / 2 : (opts.canvasHeight - size.height) / 2;

      const el: LayoutElement = {
        id: localId(),
        elementType: opts.elementType,
        shapeType: opts.shapeType,
        name: opts.name ?? defaultName(opts.elementType, opts.shapeType, opts.markerKind ?? null),
        x: Math.round(x),
        y: Math.round(y),
        width: size.width,
        height: size.height,
        rotation: 0,
        // New elements land on top, which is what "I just added this" should
        // mean visually.
        zIndex: 0,
        ticketTypeId: null,
        gateId: null,
        markerKind: opts.markerKind ?? null,
        points: opts.shapeType === "POLYGON" ? DEFAULT_POLYGON.map((p) => ({ ...p })) : null,
        displaySettings: { showName: true, showPrice: true },
      };

      commit((prev) => [...prev, el]);
      setSelectedId(el.id);
      return el.id;
    },
    [commit]
  );

  const updateElement = useCallback(
    (id: string, patch: Partial<LayoutElement>) => {
      commit((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    },
    [commit]
  );

  const deleteElement = useCallback(
    (id: string) => {
      commit((prev) => prev.filter((e) => e.id !== id));
      setSelectedId((cur) => (cur === id ? null : cur));
    },
    [commit]
  );

  const duplicateElement = useCallback(
    (id: string) => {
      let newId: string | null = null;
      commit((prev) => {
        const source = prev.find((e) => e.id === id);
        if (!source) return prev;
        newId = localId();
        // Offset so the copy is visibly a second object rather than sitting
        // exactly on top of the original and looking like nothing happened.
        const copy: LayoutElement = {
          ...source,
          id: newId,
          name: `${source.name} copy`,
          x: source.x + 24,
          y: source.y + 24,
          points: source.points ? source.points.map((p) => ({ ...p })) : null,
          displaySettings: source.displaySettings ? { ...source.displaySettings } : null,
        };
        return [...prev, copy];
      });
      if (newId) setSelectedId(newId);
    },
    [commit]
  );

  /** Layer order is the array order; z-index is re-derived from it on save.
   *  Moving an item one step is a swap with its neighbour. */
  const moveLayer = useCallback(
    (id: string, direction: "forward" | "backward") => {
      commit((prev) => {
        const index = prev.findIndex((e) => e.id === id);
        if (index === -1) return prev;
        const target = direction === "forward" ? index + 1 : index - 1;
        if (target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
    },
    [commit]
  );

  return {
    elements,
    setElements,
    selected,
    selectedId,
    setSelectedId,
    viewport,
    setViewport,
    commit,
    preview,
    commitGesture,
    undo,
    redo,
    canUndo,
    canRedo,
    resetHistory,
    addElement,
    updateElement,
    deleteElement,
    duplicateElement,
    moveLayer,
    dirty,
    setDirty,
    historyTick,
  };
}

function defaultName(elementType: ElementType, shapeType: ShapeType, markerKind: MarkerKind | null): string {
  if (elementType === "STAGE") return "Stage";
  if (elementType === "TEXT") return "Label";
  if (elementType === "MARKER" && markerKind) {
    return markerKind
      .split("_")
      .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
      .join(" ");
  }
  const pretty: Record<ShapeType, string> = {
    RECTANGLE: "Zone",
    CIRCLE: "Zone",
    TRIANGLE: "Zone",
    ARC: "Curved zone",
    L_SHAPE: "Zone",
    POLYGON: "Custom zone",
  };
  return pretty[shapeType] ?? "Zone";
}
