"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
  Megaphone,
  UploadCloud,
  Trash2,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  AlertCircle,
  Loader2,
  LayoutTemplate,
  Rows3,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";

type Placement = "TOP" | "AFTER_BROWSE_VIBE" | "SCENES_WORTHY_ART" | "AFTER_LIVE" | "AFTER_UPCOMING" | "EVENT_DETAILS";

type Advertisement = {
  id: string;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string | null;
  title: string | null;
  order: number;
  active: boolean;
  placement: Placement;
};

const PLACEMENTS: {
  value: Placement;
  label: string;
  description: string;
  size: string;
  mobileSize: string;
  icon: typeof LayoutTemplate;
}[] = [
  {
    value: "TOP",
    label: "Top of homepage",
    description: "The carousel just below the header, above all events.",
    size: "1600 × 600px (16:6) — JPG or PNG, up to 15MB",
    mobileSize: "1200 × 450px (16:6) — JPG or PNG, up to 15MB",
    icon: LayoutTemplate,
  },
  {
    value: "AFTER_BROWSE_VIBE",
    label: "Between Browse by Vibe & Upcoming",
    description: "A wide promo banner right after the Browse by Vibe grid, above Upcoming Events (desktop/tablet).",
    size: "1900 × 370px (~5.1:1) — JPG or PNG, up to 15MB",
    mobileSize: "1200 × 234px (~5.1:1) — JPG or PNG, up to 15MB",
    icon: Rows3,
  },
  {
    value: "SCENES_WORTHY_ART",
    label: '"Scenes Worthy" illustration (mobile)',
    description: "The square illustration next to the Scenes Worthy headline on the mobile homepage.",
    size: "800 × 800px (1:1, square) — JPG or PNG, up to 15MB",
    mobileSize: "800 × 800px (1:1, square) — same crop usually works fine everywhere",
    icon: Rows3,
  },
  {
    value: "AFTER_LIVE",
    label: "Between Live & Upcoming",
    description: "A slim banner strip after the Live Events row.",
    size: "1900 × 260px (~7.3:1) — JPG or PNG, up to 15MB",
    mobileSize: "1200 × 164px (~7.3:1) — JPG or PNG, up to 15MB",
    icon: Rows3,
  },
  {
    value: "AFTER_UPCOMING",
    label: "Between Upcoming & Past",
    description: "A slim banner strip after the Upcoming Events row.",
    size: "1900 × 260px (~7.3:1) — JPG or PNG, up to 15MB",
    mobileSize: "1200 × 164px (~7.3:1) — JPG or PNG, up to 15MB",
    icon: Rows3,
  },
  {
    value: "EVENT_DETAILS",
    label: "Event details page",
    description: "A slim banner strip below the event info on every event's details page.",
    size: "1900 × 260px (~7.3:1) — JPG or PNG, up to 15MB",
    mobileSize: "1200 × 164px (~7.3:1) — JPG or PNG, up to 15MB",
    icon: Rows3,
  },
];

export default function AdvertisementsPage() {
  const [ads, setAds] = useState<Advertisement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newPlacement, setNewPlacement] = useState<Placement>("TOP");
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileFileInputRef = useRef<HTMLInputElement>(null);

  async function load() {
    const res = await fetch("/api/advertisements");
    const data = await res.json();
    setAds(data.advertisements || []);
  }

  useEffect(() => {
    load();
  }, []);

  const grouped = useMemo(() => {
    const map: Record<Placement, Advertisement[]> = {
      TOP: [],
      AFTER_BROWSE_VIBE: [],
      SCENES_WORTHY_ART: [],
      AFTER_LIVE: [],
      AFTER_UPCOMING: [],
      EVENT_DETAILS: [],
    };
    for (const ad of ads || []) {
      (map[ad.placement] ||= []).push(ad);
    }
    return map;
  }, [ads]);

  async function handleUpload() {
    if (!desktopFile) return;
    setError(null);
    setUploading(true);

    try {
      // Upload straight from the browser to Vercel Blob (via a short-lived
      // token from /api/advertisements/upload) instead of sending the file
      // bytes through this Next.js API route. Route handlers on Vercel cap
      // request bodies around 4.5MB — a desktop + mobile banner pair can
      // exceed that even well under our own 15MB-per-file limit, which
      // surfaced as an opaque "HTTP 413" that no amount of server-side
      // error handling could turn into something useful, since the
      // platform rejects the request before our code runs at all.
      const desktopBlob = await upload(`advertisements/${desktopFile.name}`, desktopFile, {
        access: "public",
        handleUploadUrl: "/api/advertisements/upload",
      });
      const mobileBlob = mobileFile
        ? await upload(`advertisements/${mobileFile.name}`, mobileFile, {
            access: "public",
            handleUploadUrl: "/api/advertisements/upload",
          })
        : null;

      const res = await fetch("/api/advertisements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: desktopBlob.url,
          mobileImageUrl: mobileBlob?.url ?? null,
          placement: newPlacement,
          linkUrl: newLinkUrl.trim() || null,
          title: newTitle.trim() || null,
        }),
      });
      let data: { error?: string } = {};
      try {
        data = await res.json();
      } catch {
        // Server returned something that isn't JSON (e.g. a raw 500/HTML
        // error page) — surface the HTTP status so this is at least
        // debuggable instead of collapsing into a silent generic message.
        throw new Error(`Server returned ${res.status} ${res.statusText || ""}`.trim());
      }
      if (!res.ok) {
        setError(data.error || `Could not upload advertisement (HTTP ${res.status}).`);
        return;
      }
      setNewLinkUrl("");
      setNewTitle("");
      setDesktopFile(null);
      setMobileFile(null);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not upload advertisement: ${err.message}`
          : "Could not upload advertisement. Please try again."
      );
    } finally {
      setUploading(false);
    }
  }

  async function toggleActive(id: string, active: boolean) {
    await fetch(`/api/advertisements/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    await load();
  }

  async function move(list: Advertisement[], index: number, direction: -1 | 1) {
    const otherIndex = index + direction;
    if (otherIndex < 0 || otherIndex >= list.length) return;
    await fetch("/api/advertisements/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aId: list[index].id, bId: list[otherIndex].id }),
    });
    await load();
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    await fetch(`/api/advertisements/${pendingDelete}`, { method: "DELETE" });
    setPendingDelete(null);
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-ink-900">
          <Megaphone className="h-6 w-6" /> Advertisements
        </h1>
        <p className="mt-1 text-sm text-ink-500">
          Manage the promotional banners shown on the public storefront homepage. Only active ads are shown — a
          slot renders nothing if it has no active banner assigned.
        </p>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="font-display text-sm font-semibold text-ink-900">Add a new banner</h3>

        <div className="mt-4">
          <label className="mb-2 block text-xs font-medium text-ink-600">Where should this banner show?</label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PLACEMENTS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setNewPlacement(p.value)}
                className={`flex flex-col items-start gap-2 rounded-xl2 border p-4 text-left transition-colors ${
                  newPlacement === p.value
                    ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-400/30"
                    : "border-mist-200 hover:border-mist-300 hover:bg-mist-50/60"
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    newPlacement === p.value ? "bg-brand-500 text-white" : "bg-mist-100 text-ink-500"
                  }`}
                >
                  <p.icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink-900">{p.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-500">{p.description}</span>
                  <span className="mt-1.5 block text-[11px] font-medium text-brand-700">{p.size}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">
              Internal label <span className="font-normal text-ink-500">(not shown publicly)</span>
            </label>
            <Input placeholder="e.g. Summer Sale Promo" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">
              Click-through link <span className="font-normal text-ink-500">(optional)</span>
            </label>
            <Input placeholder="https://…" value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setDesktopFile(file);
                e.target.value = "";
              }}
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) setDesktopFile(file);
              }}
              className="flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
            >
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-soft">
                <UploadCloud className="h-5 w-5 text-ink-500" />
              </div>
              <p className="text-sm font-medium text-ink-700">
                {desktopFile ? desktopFile.name : "Desktop image (required)"}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {PLACEMENTS.find((p) => p.value === newPlacement)?.size}
              </p>
            </div>
          </div>

          <div>
            <input
              ref={mobileFileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setMobileFile(file);
                e.target.value = "";
              }}
            />
            <div
              onClick={() => mobileFileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) setMobileFile(file);
              }}
              className="flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
            >
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-soft">
                <UploadCloud className="h-5 w-5 text-ink-500" />
              </div>
              <p className="text-sm font-medium text-ink-700">
                {mobileFile ? mobileFile.name : "Mobile image (optional)"}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {PLACEMENTS.find((p) => p.value === newPlacement)?.mobileSize}
              </p>
              <p className="mt-1 text-[11px] text-ink-400">Falls back to the desktop image if left blank.</p>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <Button onClick={handleUpload} disabled={!desktopFile || uploading}>
            {uploading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Uploading…
              </span>
            ) : (
              "Add banner"
            )}
          </Button>
        </div>
      </div>

      {!ads ? (
        <div className="py-16 text-center text-sm text-ink-500">Loading…</div>
      ) : (
        PLACEMENTS.map((p) => {
          const list = grouped[p.value];
          return (
            <div key={p.value}>
              <h3 className="mb-3 font-display text-sm font-semibold text-ink-900">{p.label}</h3>
              {list.length === 0 ? (
                <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-10 text-center">
                  <p className="text-sm text-ink-500">No banners for this slot yet — add one above.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {list.map((ad, i) => (
                    <div
                      key={ad.id}
                      className="flex flex-col gap-3 rounded-xl2 border border-mist-200 bg-white p-4 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="flex items-center gap-3 sm:contents">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ad.imageUrl}
                          alt={ad.title || "Advertisement"}
                          className="h-14 w-24 shrink-0 rounded-lg object-cover sm:h-16 sm:w-28"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink-900">
                            {ad.title || "Untitled banner"}
                            {ad.mobileImageUrl && (
                              <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                                +mobile
                              </span>
                            )}
                          </p>
                          {ad.linkUrl ? (
                            <a
                              href={ad.linkUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 flex items-center gap-1 truncate text-xs text-brand-600 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" /> {ad.linkUrl}
                            </a>
                          ) : (
                            <p className="mt-0.5 text-xs text-ink-500">No click-through link</p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-mist-100 pt-3 sm:justify-end sm:gap-1.5 sm:border-t-0 sm:border-l sm:border-mist-200 sm:pl-4 sm:pt-0">
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            onClick={() => move(list, i, -1)}
                            disabled={i === 0}
                            className="rounded-lg p-2 text-ink-500 hover:bg-mist-100 disabled:opacity-30"
                            aria-label="Move up"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => move(list, i, 1)}
                            disabled={i === list.length - 1}
                            className="rounded-lg p-2 text-ink-500 hover:bg-mist-100 disabled:opacity-30"
                            aria-label="Move down"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-xs font-medium text-ink-600">{ad.active ? "Active" : "Inactive"}</span>
                          <Toggle checked={ad.active} onChange={(v) => toggleActive(ad.id, v)} />
                        </div>
                        <button
                          onClick={() => setPendingDelete(ad.id)}
                          className="shrink-0 rounded-lg p-2 text-ink-500 hover:bg-danger/10 hover:text-danger"
                          aria-label="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete Advertisement">
        <p className="text-sm text-ink-600">This will permanently remove this banner. This action cannot be undone.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>
    </div>
  );
}
