import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { MAZE_STEPS, MAZE_VIEWBOX } from "./maze-steps";

/**
 * The maze symbol, animated by walking it.
 *
 *  walk      draws itself once, wall by wall, outward from the centre
 *  loop      breathes; the storefront's loading state
 *  progress  filled in by a scroll scene (walkMaze in motion/scene.ts)
 *
 * Every step lit is the brand book's symbol exactly, so the animation always
 * resolves to the approved artwork and never to a redraw of it.
 */
export function MazeMark({ mode, className }: { mode: "walk" | "loop" | "progress"; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={MAZE_VIEWBOX}
      fill="currentColor"
      aria-hidden
      className={cn("maze", `maze--${mode}`, className)}
    >
      {MAZE_STEPS.map((d, i) => (
        <path key={i} d={d} style={{ "--i": i } as CSSProperties} />
      ))}
    </svg>
  );
}