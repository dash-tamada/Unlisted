"use client";

import { useEffect, useRef } from "react";

/**
 * A <video> that reliably autoplays muted + looped on iOS Safari.
 *
 * Setting `muted` only as a JSX attribute isn't always enough there — React
 * sets it as an HTML attribute, but Safari's autoplay gate checks the live
 * DOM property, and on some iOS versions that property doesn't end up
 * `true` from the attribute alone. When that happens, autoplay is silently
 * blocked and the browser falls back to its native paused-video UI — a
 * blank frame with a big play button sitting in the middle, which is what
 * uploaded MP4s were showing on iPhone instead of playing as a background.
 *
 * This sets `muted` as a real DOM property (and calls `.play()` itself,
 * with an event-listener fallback until the video has data) so autoplay
 * behaves the same on iOS as everywhere else.
 */
export function AutoplayVideo({
  src,
  loop = true,
  className,
  onEnded,
}: {
  src: string;
  loop?: boolean;
  className?: string;
  onEnded?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    el.muted = true;
    el.defaultMuted = true;

    const tryPlay = () => {
      el.play().catch(() => {
        /* Still refused (e.g. Low Power Mode) — video just sits on its
           first frame, which is an acceptable fallback rather than an
           error state. */
      });
    };

    if (el.readyState >= 2) {
      tryPlay();
    } else {
      el.addEventListener("loadeddata", tryPlay, { once: true });
      return () => el.removeEventListener("loadeddata", tryPlay);
    }
  }, [src]);

  return (
    <video
      ref={ref}
      src={src}
      loop={loop}
      muted
      playsInline
      autoPlay
      preload="auto"
      onEnded={onEnded}
      className={className}
    />
  );
}
