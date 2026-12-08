"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Reveals an element the first time it scrolls into view.
 *
 * Deliberately one-shot: `unobserve` fires on the first intersection, so a
 * card doesn't re-animate every time you scroll back past it. Repeating
 * reveals read as a glitch rather than an effect once you've seen them once.
 *
 * Starts visible when IntersectionObserver is missing, rather than hiding
 * content behind a capability check — a browser without it should get a
 * plain page, never an empty one.
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(options?: { rootMargin?: string }) {
  const ref = useRef<T | null>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          setRevealed(true);
          observer.unobserve(entry.target);
        }
      },
      // Fires slightly before the element reaches the fold, so the animation
      // is already underway by the time it's actually on screen.
      { rootMargin: options?.rootMargin ?? "0px 0px -12% 0px", threshold: 0.05 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [options?.rootMargin]);

  return { ref, revealed };
}
