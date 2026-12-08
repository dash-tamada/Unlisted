"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Measures how many LAYOUT UNITS fit into one SCREEN PIXEL for an SVG.
 *
 * Everything inside an SVG is expressed in the viewBox's coordinate system and
 * scaled to fit the rendered element. That's exactly what you want for shapes
 * — a venue map should fill whatever space it's given — and exactly what you
 * DON'T want for text, stroke weights or drag handles, which need to stay a
 * constant physical size so they remain readable and grabbable.
 *
 * Multiplying a pixel size by the returned `unitsPerPixel` converts it into
 * the layout units the SVG expects, so a 15px label renders at 15px whether
 * the canvas is 1200 units wide in a 430px panel or 3000 units wide
 * full-screen.
 *
 * A ResizeObserver keeps it correct through window resizes and panel layout
 * changes, not just the first paint.
 */
export function useSvgScale(viewBoxWidth: number) {
  const ref = useRef<SVGSVGElement | null>(null);
  const [renderedWidth, setRenderedWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = () => setRenderedWidth(el.getBoundingClientRect().width);
    measure();

    // ResizeObserver rather than a window resize listener: the SVG also
    // changes size when the surrounding panel reflows (sidebar collapse,
    // properties panel appearing), which a window listener never sees.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Before the first measurement, fall back to 1 so labels render at a sane
  // size for a single frame instead of collapsing to zero and flickering.
  const unitsPerPixel = renderedWidth > 0 ? viewBoxWidth / renderedWidth : 1;

  return { ref, unitsPerPixel, renderedWidth };
}
