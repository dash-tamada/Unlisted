"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type MusicContextValue = {
  /** durationSeconds: how long to play before auto-stopping. Omit/undefined = loop until stop() is called. */
  play: (url: string, durationSeconds?: number | null) => void;
  stop: () => void;
  muted: boolean;
  toggleMute: () => void;
  isActive: boolean;
  /** True when we tried to start music but the browser's autoplay policy
   *  blocked it because there's been no user gesture yet (e.g. the
   *  starting screen auto-advances with no tap) — used to show a "tap for
   *  sound" hint instead of silently doing nothing. */
  blocked: boolean;
};

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wantsToPlayRef = useRef(false);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const attemptPlay = useCallback(() => {
    audioRef.current
      ?.play()
      .then(() => setBlocked(false))
      .catch(() => {
        // Mobile browsers block autoplay without a user gesture; a one-time
        // touch/click listener below retries playback on the participant's
        // first tap so background music still starts on phones. Surface
        // that we're waiting on a gesture instead of failing silently.
        setBlocked(true);
      });
  }, []);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    wantsToPlayRef.current = false;
    clearStopTimer();
    setIsActive(false);
    setBlocked(false);
    if (!audioRef.current) return;
    audioRef.current.pause();
    audioRef.current.currentTime = 0;
  }, [clearStopTimer]);

  const play = useCallback(
    (url: string, durationSeconds?: number | null) => {
      if (!audioRef.current) return;
      if (audioRef.current.src !== url) {
        audioRef.current.src = url;
      }
      audioRef.current.loop = true;
      audioRef.current.muted = muted;
      wantsToPlayRef.current = true;
      setIsActive(true);
      attemptPlay();

      clearStopTimer();
      if (durationSeconds && durationSeconds > 0) {
        stopTimerRef.current = setTimeout(() => stop(), durationSeconds * 1000);
      }
    },
    [attemptPlay, clearStopTimer, stop, muted]
  );

  useEffect(() => {
    function unlock() {
      if (wantsToPlayRef.current && audioRef.current?.paused) {
        attemptPlay();
      }
    }
    window.addEventListener("touchstart", unlock, { passive: true });
    window.addEventListener("click", unlock);
    return () => {
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("click", unlock);
    };
  }, [attemptPlay]);

  return (
    <MusicContext.Provider value={{ play, stop, muted, toggleMute, isActive, blocked }}>
      <audio ref={audioRef} className="hidden" playsInline />
      {children}
    </MusicContext.Provider>
  );
}

export function useMusic() {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error("useMusic must be used within MusicProvider");
  return ctx;
}
