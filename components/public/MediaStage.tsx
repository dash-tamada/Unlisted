"use client";

import { AutoplayVideo } from "./AutoplayVideo";

/**
 * Presents uploaded campaign media (image or video, any aspect ratio or
 * quality) on a clean, neutral stage: the media sits centered and fully
 * visible (object-contain, never cropped) against a solid dark backdrop.
 * No blur, no glow, no gradient blooms — the frame is quiet so the
 * uploaded media (and the CTA on top of it) reads clearly.
 */
export function MediaStage({
  src,
  type,
  videoProps,
  fadeClassName = "h-40",
  mediaClassName = "h-full w-full",
  children,
}: {
  src: string;
  type: "IMAGE" | "VIDEO";
  videoProps?: {
    loop?: boolean;
    onEnded?: () => void;
  };
  fadeClassName?: string;
  /** Sizing classes for the media element itself — lets callers cap how
   *  much of the stage a wide/tall asset is allowed to fill, while the
   *  media element stays centered via the stage's flex container. */
  mediaClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#FBF8F4]">
      <div className="absolute inset-0 flex items-center justify-center">
        {type === "IMAGE" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Campaign" className={`${mediaClassName} object-contain`} />
        ) : (
          <AutoplayVideo
            src={src}
            loop={videoProps?.loop ?? false}
            onEnded={videoProps?.onEnded}
            className={`${mediaClassName} object-contain`}
          />
        )}
      </div>
      {/* Bottom scrim: fully opaque near the bottom (where overlaid text
          lives), fading to transparent higher up — guarantees legible text
          regardless of how bright or busy the uploaded image is, instead of
          relying on a flat gradient opacity that some images can still show
          through. Cream-toned to match the storefront's light theme instead
          of the old near-black stage backdrop. */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 ${fadeClassName}`}
        style={{
          background:
            "linear-gradient(to top, #FBF8F4 0%, #FBF8F4 28%, rgba(255,251,243,0.88) 55%, rgba(255,251,243,0) 100%)",
        }}
      />

      {children}
    </div>
  );
}
