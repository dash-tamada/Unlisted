"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

/** Backdrop + centered wrapper for the event-details popup. Closing (via
 *  Escape, clicking the backdrop, or the X button inside EventDetailsContent)
 *  calls router.back() — since this only ever renders through the
 *  intercepted @modal route, there's always a real page underneath to
 *  return to. Locks page scroll while open. */
export function EventModalOverlay({
  children,
  maxWidthClassName = "max-w-4xl",
  showClose = false,
}: {
  children: React.ReactNode;
  maxWidthClassName?: string;
  /** Render the overlay's own X. Needed when the content inside has no
   *  close control of its own — the full event layout is shared with the
   *  real page, which obviously must not draw a close button. */
  showClose?: boolean;
}) {
  const router = useRouter();
  const close = useCallback(() => router.back(), [router]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close]);

  return (
    <div
      // NOT items-center. When a flex child is taller than a scrolling flex
      // container, align-items: center overflows it equally top and bottom —
      // and the top overflow is unreachable, because scrolling cannot go
      // above the content box origin. That silently ate the banner and title
      // of every event opened in this modal, while a hard refresh (which
      // bypasses the modal for the real page) looked fine.
      //
      // items-start keeps the top reachable; the child centres itself with
      // `my-auto` below, which respects the scrollable area instead of
      // overflowing out of it.
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-surface-container-lowest/90 px-4 py-6 backdrop-blur-2xl sm:py-10"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className={`relative my-auto w-full ${maxWidthClassName}`}>
        {showClose && (
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            // sticky rather than absolute: the panel scrolls inside the
            // overlay, and an absolutely-positioned X would scroll off the
            // top and strand anyone who scrolled before deciding to leave.
            className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant bg-surface/95 text-on-surface shadow-sm backdrop-blur transition-transform duration-quick ease-spring hover:scale-110"
          >
            <X className="h-5 w-5" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
