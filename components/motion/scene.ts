"use client";

import { useEffect, useRef } from "react";

/**
 * The storefront's scroll engine: one passive scroll listener and one frame
 * callback shared by every scroll scene on the page.
 *
 * A scene turns its progress (0 to 1) into styles written straight onto the
 * few elements that move. It must never publish progress as a CSS variable on
 * a container: variables inherit, so every descendant is restyled on every
 * frame. That was measured at a hundred times the cost of this.
 *
 * Progress is the real scroll position with no easing added. Browsers already
 * smooth their own scrolling, and anything trailing behind it reads as lag.
 */
export type Mode =
  /** Sticky scenes: 0 when the element's top reaches the top of the screen,
   *  1 when its bottom reaches the bottom. */
  | "pin"
  /** 0 as the element enters from below, 1 once all of it has arrived. */
  | "arrive"
  /** The whole document. */
  | "page";

export type Draw = (p: number) => void;

type Scene = { measure: (vh: number) => number; draw: Draw; p: number; next: number };

const scenes = new Set<Scene>();
let raf = 0;

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

function frame() {
  raf = 0;
  const vh = window.innerHeight;
  // All reads, then all writes, so nothing forces a second layout.
  scenes.forEach((s) => (s.next = clamp(s.measure(vh))));
  scenes.forEach((s) => {
    // Off-screen scenes sit at 0 or 1 and cost nothing.
    if (s.next === s.p) return;
    s.p = s.next;
    s.draw(s.p);
  });
}

function wake() {
  if (!raf) raf = requestAnimationFrame(frame);
}

export function prefersStill() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function addScene(measure: (vh: number) => number, draw: Draw) {
  const scene: Scene = { measure, draw, p: -1, next: 0 };
  scenes.add(scene);
  if (scenes.size === 1) {
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
  }
  wake();
  return {
    redraw(next?: Draw) {
      if (next) scene.draw = next;
      scene.p = -1;
      wake();
    },
    stop() {
      scenes.delete(scene);
      if (scenes.size === 0) {
        window.removeEventListener("scroll", wake);
        window.removeEventListener("resize", wake);
      }
    },
  };
}

function measureFor(el: HTMLElement, mode: Mode) {
  return (vh: number) => {
    if (mode === "page") {
      const room = document.documentElement.scrollHeight - vh;
      return room > 0 ? window.scrollY / room : 0;
    }
    const r = el.getBoundingClientRect();
    if (mode === "arrive") return (vh - r.top) / r.height;
    const travel = r.height - vh;
    return travel > 0 ? -r.top / travel : r.top <= 0 ? 1 : 0;
  };
}

/**
 * Attach the returned ref to a scene's outer element. `setup` finds and
 * measures what it needs and returns the function that draws a given
 * progress; it runs again whenever the scene changes size. `still` is the
 * single frame shown to visitors who asked for reduced motion.
 */
export function useScene<T extends HTMLElement>(mode: Mode, setup: (el: T) => Draw, still = 1) {
  const ref = useRef<T | null>(null);
  const setupRef = useRef(setup);
  setupRef.current = setup;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersStill()) {
      setupRef.current(el)(still);
      return;
    }
    const scene = addScene(measureFor(el, mode), setupRef.current(el));
    let first = true;
    const ro = new ResizeObserver(() => {
      // Fires once on observe, which the call above has already covered.
      if (first) first = false;
      else scene.redraw(setupRef.current(el));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      scene.stop();
    };
  }, [mode, still]);
  return ref;
}

/** Brings a list of elements up one after another. Element i is lit as
 *  `p * span` passes `at(i)`. Only the ones changing right now are written. */
export function lightUp(
  els: ArrayLike<HTMLElement | SVGElement>,
  { span, at = (i) => i, floor = 0 }: { span: number; at?: (i: number) => number; floor?: number }
): Draw {
  const list = Array.from(els);
  const shown = list.map(() => -1);
  return (p) => {
    list.forEach((el, i) => {
      const v = Math.round(clamp(p * span - at(i), floor, 1) * 20) / 20;
      if (v === shown[i]) return;
      shown[i] = v;
      el.style.opacity = String(v);
    });
  };
}

/** Walks a <MazeMark mode="progress"> found inside `el`. */
export function walkMaze(el: HTMLElement) {
  return lightUp(el.querySelectorAll<SVGPathElement>(".maze--progress path"), { span: 31 });
}
