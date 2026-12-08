"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Camera, Loader2, Trash2, UploadCloud } from "lucide-react";

type Photo = { id: string; url: string; createdAt: string };

/** Lets an admin build up a photo gallery for a campaign any time after the
 *  event — shown on the public event details page once the event is past,
 *  in place of the Book/Register Now CTA which no longer makes sense once
 *  it's over. Multi-upload: each file picked/dropped uploads immediately
 *  and appends to the grid, no separate "save" step.
 *
 *  Uploads go straight to Blob from the browser (see
 *  app/api/campaigns/[id]/photos/upload-token/route.ts) rather than
 *  through this Next.js app's own request body — any app/api/** route has
 *  a hard ~4.5MB platform-enforced body limit, which is what made photos
 *  much over a couple MB fail before this change. */
export function EventPhotosPanel({ campaignId }: { campaignId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/campaigns/${campaignId}/photos`)
      .then((res) => res.json())
      .then((data) => setPhotos(data.photos || []))
      .catch(() => setPhotos([]));
  }, [campaignId]);

  async function handleFiles(files: FileList | File[]) {
    setError(null);
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (!["image/jpeg", "image/png", "image/jpg"].includes(file.type)) {
          setError("Only JPG, PNG, or JPEG files are supported.");
          continue;
        }
        try {
          const blob = await upload(`campaigns/${campaignId}/eventPhoto-${Date.now()}-${file.name}`, file, {
            access: "public",
            handleUploadUrl: `/api/campaigns/${campaignId}/photos/upload-token`,
          });

          const res = await fetch(`/api/campaigns/${campaignId}/photos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: blob.url }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data.error || "Upload failed.");
            continue;
          }
          setPhotos((prev) => [data.photo, ...(prev || [])]);
        } catch {
          setError("Upload failed. Please try again.");
        }
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(photoId: string) {
    setDeletingId(photoId);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/photos/${photoId}`, { method: "DELETE" });
      if (res.ok) {
        setPhotos((prev) => (prev || []).filter((p) => p.id !== photoId));
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-5">
      <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
        <Camera className="h-4 w-4 text-ink-500" /> Event Photos
      </h3>
      <p className="mt-1 text-xs text-ink-500">
        Add photos here any time after the event wraps up — they replace the Book/Register Now button on the
        public event page once it's past, so visitors have something to look back at.
      </p>

      <p className="mt-1.5 text-xs font-semibold text-brand-700">
        Recommended size: 1200 × 1200 px (1:1 square)
      </p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
        }}
        className="mt-4 flex min-h-[100px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-4 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {uploading ? (
          <div className="flex items-center gap-2 text-ink-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Uploading…</span>
          </div>
        ) : (
          <>
            <UploadCloud className="mb-1.5 h-5 w-5 text-ink-500" />
            <p className="text-sm font-medium text-ink-700">Click to upload or drag & drop — multiple at once</p>
            <p className="mt-0.5 text-xs text-ink-500">JPG · PNG · JPEG</p>
          </>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {photos === null ? (
        <p className="mt-4 text-xs text-ink-500">Loading…</p>
      ) : photos.length > 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((photo) => (
            <div key={photo.id} className="group relative aspect-square overflow-hidden rounded-lg bg-mist-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="" className="h-full w-full object-cover" />
              <button
                onClick={() => handleDelete(photo.id)}
                disabled={deletingId === photo.id}
                aria-label="Delete photo"
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink-950/70 text-white opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-100"
              >
                {deletingId === photo.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-xs text-ink-500">No photos added yet.</p>
      )}
    </div>
  );
}
