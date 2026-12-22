"use client";

import { useEffect } from "react";

/**
 * Plays every one-time entrance on the site.
 *
 * Anything marked `data-reveal` gets `data-in` the first time it is on
 * screen; app/motion.css holds what each kind of reveal looks like. One
 * observer for the whole document means server components can animate without
 * becoming client components. Items that arrive together are numbered (--ri)
 * so a row opens one after another, however many columns it happens to have.
 *
 * Content is only hidden while <html data-motion> is set, which the inline
 * script in app/layout.tsx does, and withdraws if this never mounts. With no
 * JavaScript the page is simply there.
 */
export function MotionRoot() {
  useEffect(() => {
    (window as unknown as { __motion?: boolean }).__motion = true;

    const io = new IntersectionObserver(
      (entries) => {
        let i = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          el.style.setProperty("--ri", String(Math.min(i++, 7)));
          el.setAttribute("data-in", "");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.05 }
    );

    const scan = (root: ParentNode) =>
      root.querySelectorAll<HTMLElement>("[data-reveal]:not([data-in])").forEach((el) => io.observe(el));
    scan(document);

    const mo = new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.matches("[data-reveal]:not([data-in])")) io.observe(n);
          scan(n);
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return null;
}