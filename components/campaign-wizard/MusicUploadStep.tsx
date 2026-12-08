"use client";

import { useRef, useState } from "react";
import { Music2, Loader2, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/cn";

export function MusicUploadStep({
  campaignId,
  existingUrl,
  existingDurationSeconds,
  onUploaded,
  onRemoved,
  onDurationChange,
}: {
  campaignId: string;
  existingUrl?: string | null;
  existingDurationSeconds?: number | null;
  onUploaded: (url: string) => void;
  onRemoved: () => void;
  onDurationChange: (seconds: number | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(existingUrl || null);
  const [limited, setLimited] = useState(existingDurationSeconds != null);
  const [duration, setDuration] = useState<number>(existingDurationSeconds || 30);

  async function handleFile(file: File) {
    setError(null);
    if (!["audio/mpeg", "audio/mp3"].includes(file.type)) {
      setError("Only MP3 files are supported.");
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append("kind", "music");
    formData.append("file", file);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/media`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed.");
        return;
      }
      setUrl(data.url);
      onUploaded(data.url);
    } finally {
      setUploading(false);
    }
  }

  function selectMode(nextLimited: boolean) {
    setLimited(nextLimited);
    onDurationChange(nextLimited ? duration : null);
  }

  function updateDuration(seconds: number) {
    const clamped = Math.max(5, Math.min(600, seconds || 5));
    setDuration(clamped);
    if (limited) onDurationChange(clamped);
  }

  return (
    <div>
      <h3 className="font-display text-base font-semibold text-ink-900">Background Music</h3>
      <p className="mt-1 text-sm text-ink-500">
        Optional. Plays automatically on the landing page and continues until the participant enters the quiz or
        exits — unless you set a play duration below.
      </p>

      <div
        onClick={() => inputRef.current?.click()}
        className="mt-4 flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".mp3,audio/mpeg"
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
        ) : url ? (
          <div className="flex w-full flex-col items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" /> Music uploaded
            </div>
            <audio src={url} controls className="mt-1 w-full max-w-sm" onClick={(e) => e.stopPropagation()} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                setUrl(null);
                onRemoved();
              }}
              className="mt-1 flex items-center gap-1 text-xs text-ink-500 hover:text-danger"
            >
              <X className="h-3 w-3" /> Remove
            </button>
          </div>
        ) : (
          <>
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-soft">
              <Music2 className="h-5.5 w-5.5 text-ink-500" />
            </div>
            <p className="text-sm font-medium text-ink-700">Click to upload MP3</p>
            <p className="mt-1 text-xs text-ink-500">Skip this step if no music is needed</p>
          </>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {url && (
        <div className="mt-4 rounded-xl border border-mist-200 p-4">
          <p className="mb-3 text-xs font-medium text-ink-600">Play duration</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => selectMode(false)}
              className={cn(
                "flex-1 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
                !limited ? "border-ink-900 bg-ink-900 text-white" : "border-mist-200 text-ink-600 hover:border-mist-300"
              )}
            >
              Loop until quiz starts
              <span className="block text-xs opacity-70">Default — stops when the participant leaves or enters the quiz</span>
            </button>
            <button
              type="button"
              onClick={() => selectMode(true)}
              className={cn(
                "flex-1 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
                limited ? "border-ink-900 bg-ink-900 text-white" : "border-mist-200 text-ink-600 hover:border-mist-300"
              )}
            >
              Stop after a set time
              <span className="block text-xs opacity-70">Music auto-stops even if they're still on the page</span>
            </button>
          </div>

          {limited && (
            <div className="mt-3 flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={600}
                value={duration}
                onChange={(e) => updateDuration(Number(e.target.value))}
                className="w-28 rounded-lg border border-mist-200 px-3 py-2 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
              />
              <span className="text-sm text-ink-500">seconds</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
