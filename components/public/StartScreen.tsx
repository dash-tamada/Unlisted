"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { MediaStage } from "./MediaStage";
import { useMusic } from "./MusicProvider";

export function StartScreen({
  code,
  mediaUrl,
  mediaType,
  durationSeconds,
  musicUrl,
}: {
  code: string;
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  durationSeconds: number;
  musicUrl?: string | null;
}) {
  const router = useRouter();
  const music = useMusic();
  const [ready, setReady] = useState(false);

  // Dual-Screen Spin Wheel — carries `?display=<sessionId>&token=<joinToken>`
  // (set only when this page was reached via a WheelDisplaySession QR scan)
  // through every hop of the start -> landing -> register -> spin flow. Both
  // params travel together: `token` is what register/page.tsx presents to
  // the connect endpoint to prove it scanned the QR currently on screen,
  // not an old cached/screenshotted one (see lib/wheel-display.ts's
  // joinToken comment). Read directly off window.location rather than
  // next/navigation's useSearchParams to avoid forcing this page behind a
  // Suspense boundary at build time, same convention already used elsewhere
  // in this app. Absent for every ordinary (non-QR) visit, which is the
  // overwhelming majority — nothing below changes when it's absent.
  function nextUrl(path: string): string {
    if (typeof window === "undefined") return path;
    const search = new URLSearchParams(window.location.search);
    const display = search.get("display");
    if (!display) return path;
    const token = search.get("token");
    const qs = new URLSearchParams({ display, ...(token ? { token } : {}) });
    return `${path}?${qs.toString()}`;
  }

  useEffect(() => {
    // Let the entrance animation settle before the progress bar starts filling.
    const t = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    // Browsers won't play audio with sound until there's been a genuine tap
    // somewhere on the page — queuing the track here (rather than waiting
    // for the landing page to mount) means any incidental tap during this
    // intro screen (a scroll, a stray touch, tapping to skip a video) is
    // enough to unlock it. The landing page calls play() again with the
    // real duration once it mounts, which just picks up the already-primed
    // (and possibly already-playing) track rather than restarting it.
    if (musicUrl) music.play(musicUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicUrl]);

  useEffect(() => {
    if (mediaType === "IMAGE") {
      const timer = setTimeout(() => {
        router.replace(nextUrl(`/campaign/${code}/landing`));
      }, Math.max(1, durationSeconds) * 1000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, durationSeconds, code, router]);

  return (
    <div className="h-dvh w-full bg-[#FBF8F4]">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="h-full w-full"
      >
        <MediaStage
          src={mediaUrl}
          type={mediaType}
          videoProps={{
            onEnded: () => router.replace(nextUrl(`/campaign/${code}/landing`)),
          }}
        >
          {mediaType === "IMAGE" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-8 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
              <div className="h-1 w-40 overflow-hidden rounded-full bg-ink-900/10">
                <motion.div
                  className="h-full rounded-full bg-[#521B2D]"
                  initial={{ width: "0%" }}
                  animate={{ width: ready ? "100%" : "0%" }}
                  transition={{ duration: Math.max(1, durationSeconds), ease: "linear" }}
                />
              </div>
            </div>
          )}
        </MediaStage>
      </motion.div>
    </div>
  );
}
