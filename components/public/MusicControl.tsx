"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useMusic } from "./MusicProvider";

export function MusicControl() {
  const { isActive, muted, blocked, toggleMute } = useMusic();

  if (!isActive) return null;

  return (
    <div className="pointer-events-none flex items-center gap-2">
      {/* Mobile browsers won't autoplay audio with sound until the
          participant interacts with the page — since the starting screen
          advances on its own with no tap, music is silently queued up
          rather than actually playing until then. This hint makes that
          visible instead of it just looking broken. */}
      {blocked && (
        <span className="animate-pulse rounded-full border border-white/15 bg-ink-950/50 px-2.5 py-1 text-[11px] font-medium text-white/70 backdrop-blur-sm">
          Tap for sound
        </span>
      )}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "Unmute background music" : "Mute background music"}
        className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-ink-950/50 text-white/80 backdrop-blur-sm transition-colors hover:bg-ink-950/70"
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
    </div>
  );
}
