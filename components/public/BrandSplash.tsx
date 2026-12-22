"use client";

import { useEffect } from "react";
import { UnlisteddLetters, UnlisteddTagline } from "@/components/brand/UnlisteddLogo";
import { MazeMark } from "@/components/brand/MazeMark";
import { Doors } from "@/components/motion/Doors";

export const INTRO_SEEN_KEY = "unlistedd:splash-seen";
/** When the doors begin to part by themselves. Matches app/motion.css. */
const DOORS_AT_MS = 1950;

/**
 * The opening: the maze walks itself, the name rises out of it, light runs
 * down the seam, and the logo parts as two doors onto the homepage.
 *
 * Once per tab, and only when the homepage is where someone arrives. Whether
 * to play is decided by the inline script in app/layout.tsx before the first
 * paint, so a returning visitor never sees a flash of it, and it is all CSS
 * animation from there: it starts before React loads and ends without it.
 *
 * Never in the way. It ignores the pointer, and any click, scroll or key
 * opens the doors at once.
 */
export function BrandSplash() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "play") return;
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      /* Storage blocked: worst case it plays again next time. */
    }

    const skip = () => {
      // Already opening: starting again would slam them shut first.
      const doors = document.querySelector(".intro .door--right")?.getAnimations()[0];
      if (root.dataset.intro !== "play" || Number(doors?.currentTime ?? 0) >= DOORS_AT_MS) return;
      root.dataset.intro = "skip";
      root.dataset.enter = "now";
    };
    const events = ["pointerdown", "wheel", "touchmove", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, skip, { passive: true, once: true }));
    const onEnd = (e: AnimationEvent) => {
      if (/^door-(part|skip)-right$/.test(e.animationName)) root.dataset.intro = "done";
    };
    document.addEventListener("animationend", onEnd);
    // Backstop for a page so slow the doors parted before this ran.
    // By now the hero has finished entering too, so its delay can go.
    const timer = setTimeout(() => {
      root.dataset.intro = "done";
      delete root.dataset.enter;
    }, 5000);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("animationend", onEnd);
      events.forEach((e) => window.removeEventListener(e, skip));
    };
  }, []);

  return (
    // Decorative: the page underneath carries the real content.
    <div className="intro" aria-hidden>
      <Doors>
        <div className="intro__mark">
          <MazeMark mode="walk" className="intro__symbol" />
          <UnlisteddLetters className="intro__word" />
          <UnlisteddTagline className="intro__tag" />
        </div>
      </Doors>
    </div>
  );
}