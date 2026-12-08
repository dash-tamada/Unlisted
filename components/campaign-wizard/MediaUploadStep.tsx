"use client";

import { useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { UploadCloud, Image as ImageIcon, Video, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";

const MEDIA_GUIDANCE = {
  start: "1920 × 1080 px (16:9)",
  landing: "1920 × 1080 px (16:9)",
  logo: "512 × 512 px (1:1 square; transparent PNG preferred)",
  wheel: "1200 × 1200 px (1:1 square)",
  eventBanner: "900 × 1200 px (3:4 portrait)",
  spotlightImage: "900 × 1200 px (3:4 portrait) — same as the Events Image",
  eventDetailBanner: "1600 × 900 px (16:9)",
  eventBookingBanner: "1600 × 200 px (8:1 horizontal)",
} as const;

// Kinds that upload straight to Blob from the browser via
// app/api/campaigns/[id]/media/upload-token/route.ts, instead of routing
// the raw file through this Next.js route's POST handler. See that
// route's doc comment for why: any app/api/** route has a hard ~4.5MB
// request body limit enforced by Vercel itself, so the old path silently
// capped out well under the 5MB these event-facing images are meant to
// support (reported as "restricted to 1MB"). start/landing/logo/wheel/
// music stay on the old path for now — same underlying ceiling applies to
// them too, but that's a separate, larger cleanup out of scope here.
const CLIENT_UPLOAD_KINDS = ["eventBanner", "spotlightImage", "eventDetailBanner", "eventBookingBanner"] as const;

export function MediaUploadStep({
  campaignId,
  kind,
  title,
  description,
  existingUrl,
  existingType,
  onUploaded,
}: {
  campaignId: string;
  kind: "start" | "landing" | "logo" | "wheel" | "eventBanner" | "spotlightImage" | "eventDetailBanner" | "eventBookingBanner";
  title: string;
  description: string;
  existingUrl?: string | null;
  existingType?: "IMAGE" | "VIDEO" | null;
  onUploaded: (url: string, type: "IMAGE" | "VIDEO") => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; type: "IMAGE" | "VIDEO" } | null>(
    existingUrl && existingType ? { url: existingUrl, type: existingType } : null
  );
  const imageOnly =
    kind === "logo" || kind === "wheel" || kind === "eventBanner" || kind === "spotlightImage" || kind === "eventDetailBanner" || kind === "eventBookingBanner";

  async function handleFile(file: File) {
    setError(null);
    const isImage = ["image/jpeg", "image/png", "image/jpg"].includes(file.type);
    const isVideo = file.type === "video/mp4";
    if (imageOnly ? !isImage : !isImage && !isVideo) {
      setError(imageOnly ? "Only JPG, PNG, or JPEG files are supported." : "Only JPG, PNG, JPEG, or MP4 files are supported.");
      return;
    }

    setUploading(true);
    try {
      let url: string;

      if ((CLIENT_UPLOAD_KINDS as readonly string[]).includes(kind)) {
        const blob = await upload(`campaigns/${campaignId}/${kind}-${Date.now()}-${file.name}`, file, {
          access: "public",
          handleUploadUrl: `/api/campaigns/${campaignId}/media/upload-token`,
        });
        url = blob.url;

        // The direct-to-Blob upload above never touches our own server, so
        // this small JSON call is what actually saves the resulting URL
        // onto the campaign — see the PATCH handler in
        // app/api/campaigns/[id]/media/route.ts.
        const saveRes = await fetch(`/api/campaigns/${campaignId}/media`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, url }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok) {
          setError(saveData.error || "Upload failed.");
          return;
        }
      } else {
        const formData = new FormData();
        formData.append("kind", kind);
        formData.append("file", file);
        const res = await fetch(`/api/campaigns/${campaignId}/media`, { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Upload failed.");
          return;
        }
        url = data.url;
      }

      const type: "IMAGE" | "VIDEO" = isVideo ? "VIDEO" : "IMAGE";
      setPreview({ url, type });
      onUploaded(url, type);
    } catch {
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <h3 className="font-display text-base font-semibold text-ink-900">{title}</h3>
      <p className="mt-1 text-sm text-ink-500">{description}</p>
      <p className="mt-1.5 text-xs font-semibold text-brand-700">
        Recommended size: {MEDIA_GUIDANCE[kind]}
      </p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file) handleFile(file);
        }}
        className="mt-4 flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.mp4,image/jpeg,image/png,video/mp4"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />

        {uploading ? (
          <div className="flex flex-col items-center gap-2 text-ink-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Uploading…</span>
          </div>
        ) : preview ? (
          <div className="flex w-full flex-col items-center gap-3">
            {preview.type === "IMAGE" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt="Preview" className="max-h-48 rounded-xl object-contain shadow-soft" />
            ) : (
              <video src={preview.url} controls className="max-h-48 rounded-xl shadow-soft" />
            )}
            <div className="flex items-center gap-1.5 text-xs font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" /> Uploaded — click to replace
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-soft">
              <UploadCloud className="h-5.5 w-5.5 text-ink-500" />
            </div>
            <p className="text-sm font-medium text-ink-700">Click to upload or drag & drop</p>
            <p className="mt-1 flex items-center gap-3 text-xs text-ink-500">
              <span className="flex items-center gap-1"><ImageIcon className="h-3 w-3" /> JPG · PNG · JPEG</span>
              {!imageOnly && <span className="flex items-center gap-1"><Video className="h-3 w-3" /> MP4</span>}
            </p>
          </>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
