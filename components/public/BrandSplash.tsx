"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { UnlisteddLockup } from "@/components/brand/UnlisteddLogo";

/** Once per tab, not once per page load. A brand splash is a greeting; the
 *  second time in ninety seconds it is an obstacle between someone and the
 *  thing they came back for. Cleared when the tab closes, so a genuine
 *  return visit tomorrow gets it again. */
const SEEN_KEY = "unlistedd:splash-seen";

/** Matches the .brand-splash keyframes in globals.css. The CSS is what
 *  actually hides the overlay; this only decides when to unmount the
 *  element, so a mismatch here would leave an invisible div in the tree, not
 *  a visible splash. */
const TOTAL_MS = 1500;

/** useLayoutEffect runs before the browser paints, which is what lets a
 *  returning visitor skip the splash with no flash of burgundy. It warns when
 *  called during SSR, so on the server we fall back to useEffect — the
 *  server render always includes the overlay anyway, which is the point:
 *  the splash is in the initial HTML, so there is no moment where the page
 *  shows first and the splash drops in on top of it. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function BrandSplash() {
  const [visible, setVisible] = useState(true);

  useIsomorphicLayoutEffect(() => {
    let seen = false;
    // Private browsing and locked-down cookie settings can make
    // sessionStorage throw on access, not just return null. Failing that
    // read should mean "show the splash", never "crash the homepage".
    try {
      seen = window.sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      seen = false;
    }

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (seen || reduced) {
      setVisible(false);
      return;
    }

    try {
      window.sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* Nothing to do — worst case the splash plays again next navigation. */
    }

    const timer = setTimeout(() => setVisible(false), TOTAL_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div
      className="brand-splash pointer-events-none fixed inset-0 z-[100] flex items-center justify-center"
      // Decorative: the page underneath carries the real content, and a
      // screen reader announcing "UNLISTEDD" before the document it is already
      // reading adds nothing.
      aria-hidden
    >
      {/* Gold on burgundy — inherits colour from .brand-splash. 160px
          clears the brand book's 100px digital minimum (p.08). */}
      <UnlisteddLockup className="brand-splash__mark h-auto w-[160px] select-none" />
    </div>
  );
}
