import type { ReactNode } from "react";

/** Where the two doors meet: a stepped line cut like the logo's own walls, so
 *  they lock into each other. Percentages of the screen, top to bottom. */
const SEAM: readonly (readonly [number, number])[] = [
  [50, 0], [50, 9], [53, 9], [53, 17], [48, 17], [48, 29], [51.5, 29], [51.5, 38], [47, 38], [47, 46],
  [50, 46], [50, 54], [53, 54], [53, 62], [48.5, 62], [48.5, 71], [52, 71], [52, 83], [47, 83], [47, 91],
  [50, 91], [50, 100],
];

const seam = SEAM.map(([x, y]) => `${x}% ${y}%`).join(",");
const CLIP = {
  left: `polygon(0% 0%,${seam},0% 100%)`,
  right: `polygon(100% 0%,${seam},100% 100%)`,
};
const LINE = SEAM.map(([x, y]) => `${x},${y}`).join(" ");

/** A pair of interlocking burgundy doors filling the screen. `children` is
 *  painted into both, each half clipped by its own door, so artwork centred
 *  on the seam parts with them. */
export function Doors({ children }: { children?: ReactNode }) {
  return (
    <>
      {(["left", "right"] as const).map((side) => (
        <div key={side} className={`door door--${side}`} style={{ clipPath: CLIP[side], WebkitClipPath: CLIP[side] }}>
          {children}
          <svg className="door__seam" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polyline points={LINE} fill="none" stroke="#B79663" strokeWidth="3" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      ))}
    </>
  );
}