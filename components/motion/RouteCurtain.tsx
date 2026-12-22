"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MazeMark } from "@/components/brand/MazeMark";
import { Doors } from "./Doors";
import { prefersStill } from "./scene";

/** How long the doors take to meet. Matches .curtain in app/motion.css. */
const CLOSE_MS = 260;
const OPEN_MS = 480;
/** If a page never arrives, the doors open anyway. */
const GIVE_UP_MS = 2500;

/** Consoles, checkout and the in-event games keep plain, instant navigation:
 *  people there are working or paying, not wandering. */
const PLAIN = /^\/(admin|staff|api|orders|go|d|f|feedback)(\/|$)|^\/campaign\/[^/]+\/(?!event\/?$)/;

/** Doors between storefront pages: they close on the page you are leaving and
 *  open on the one you asked for, which also covers the time it takes to load. */
export function RouteCurtain() {
  const pathname = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDivElement | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pending = useRef(false);

  function open() {
    const el = ref.current;
    if (!el || !pending.current) return;
    pending.current = false;
    timers.current.forEach(clearTimeout);
    el.dataset.state = "open";
    timers.current = [setTimeout(() => (el.dataset.state = "idle"), OPEN_MS)];
  }

  useEffect(() => {
    // One frame for the new page to paint behind the doors before they part.
    const id = setTimeout(open, 30);
    return () => clearTimeout(id);
  }, [pathname]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target || link.hasAttribute("download") || link.origin !== window.location.origin) return;
      // Off-centre carousel cards and the like decide for themselves.
      if (link.getAttribute("aria-hidden") === "true" || (e.target as Element).closest("a[href] button")) return;
      if (link.pathname === window.location.pathname) return;
      if (PLAIN.test(link.pathname) || PLAIN.test(window.location.pathname) || prefersStill()) return;

      const el = ref.current;
      if (!el) return;
      e.preventDefault();
      if (pending.current) return;
      pending.current = true;
      const href = link.pathname + link.search + link.hash;
      router.prefetch(href);
      timers.current.forEach(clearTimeout);
      el.dataset.state = "close";
      timers.current = [setTimeout(() => router.push(href), CLOSE_MS), setTimeout(open, GIVE_UP_MS)];
    }
    // Capture, so this runs before next/link's own handler, which steps aside
    // once the event is already handled.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return (
    <div ref={ref} className="curtain" data-state="idle" aria-hidden>
      <Doors />
      <MazeMark mode="loop" className="curtain__mark" />
    </div>
  );
}