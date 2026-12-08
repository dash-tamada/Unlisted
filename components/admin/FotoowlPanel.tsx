"use client";

import { useCallback, useEffect, useState } from "react";
import { Camera, Search, Save, ExternalLink, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FotoowlSyncButton } from "./FotoowlSyncButton";

type Gallery = { id: number; name: string; date?: string; expired: boolean };
type Settings = { fotoowlEventId: number | null; startDate: string | null; endDate: string | null; fotoowlSyncStatus: string; fotoowlSyncError: string | null; configured: boolean; canLink: boolean; galleries: Gallery[]; hasMore: boolean };

export function FotoowlPanel({ campaignId }: { campaignId: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = useCallback(async (query = "", nextPage = 0, signal?: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/fotoowl?${new URLSearchParams({ search: query, page: String(nextPage) })}`, { signal });
      const data = await response.json();
      if (signal?.aborted) return;
      if (typeof data.canLink === "boolean") { setSettings(data); setSelected(data.fotoowlEventId ? String(data.fotoowlEventId) : ""); }
      if (!response.ok) throw new Error(data.error || "Could not load galleries.");
      setPage(nextPage);
    } catch (err) { if (!signal?.aborted) setError(err instanceof Error ? err.message : "Could not connect. Try again."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [campaignId]);

  useEffect(() => { const abort = new AbortController(); void load("", 0, abort.signal); return () => abort.abort(); }, [load]);

  async function save() {
    setSaving(true); setError(""); setSaved(false);
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/fotoowl`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId: selected ? Number(selected) : null }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save gallery.");
      setSettings(s => s ? { ...s, fotoowlEventId: data.eventId, fotoowlSyncStatus: data.eventId ? "LINKED" : "NONE", fotoowlSyncError: null } : s); setSaved(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save gallery."); }
    finally { setSaving(false); }
  }

  async function createGallery() {
    setSaving(true); setError(""); setSaved(false);
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/fotoowl`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create the gallery.");
      await load(search, page); setSaved(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create the gallery."); }
    finally { setSaving(false); }
  }

  return (
    <section className="rounded-2xl border border-mist-200 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><Camera className="h-6 w-6 text-brand-500" /><h2 className="text-xl font-semibold text-ink-900">Find your event photos</h2></div>
      <p className="mt-3 max-w-2xl text-sm text-ink-600">Your event and FotoOwl gallery share one connection. Upload photos in FotoOwl; ticket holders find their matches here using their profile photo, for 15 days after the event ends.</p>
      <a href={settings?.fotoowlEventId ? `https://dashboard.fotoowl.ai/event/gallery?event_id=${settings.fotoowlEventId}` : "https://dashboard.fotoowl.ai"} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-600">{settings?.fotoowlEventId ? "Open connected gallery" : "Open FotoOwl"} <ExternalLink className="h-4 w-4" /></a>
      {settings?.fotoowlEventId && <p className="mt-3 text-sm font-medium text-green-700">Connected · FotoOwl gallery {settings.fotoowlEventId}</p>}
      {settings?.fotoowlEventId && !settings.startDate && <p className="mt-2 text-sm text-amber-800">Confirm the event start and end times in Details before publishing.{settings.galleries.find(g => g.id === settings.fotoowlEventId)?.date ? ` FotoOwl date: ${settings.galleries.find(g => g.id === settings.fotoowlEventId)!.date}.` : ""}</p>}
      {settings && !settings.fotoowlEventId && settings.fotoowlSyncStatus === "QUEUED" && <p role="status" className="mt-3 text-sm text-ink-600">{settings.startDate ? "Your gallery is queued for creation." : "Save the event start time in Details to create its gallery automatically."}</p>}
      {settings?.fotoowlSyncStatus === "CREATING" && <p role="status" className="mt-3 text-sm text-ink-600">Creating your FotoOwl gallery… Refresh its status shortly.</p>}
      {settings?.fotoowlSyncError && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{settings.fotoowlSyncError}</p>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="mt-4 text-sm text-green-700">{selected ? "Gallery connected. Photo search opens after the event ends." : "Photo search disabled."}</p>}
      {loading && <p role="status" className="mt-5 text-sm text-ink-500">Loading FotoOwl galleries...</p>}
      {settings && !settings.configured && <p className="mt-4 text-sm text-amber-800">The FotoOwl connection needs to be configured by the site administrator.</p>}
      {settings && !settings.canLink && <p className="mt-5 text-sm text-ink-600">{settings.fotoowlEventId ? `Connected gallery: ${settings.fotoowlEventId}.` : "No gallery connected."} A platform administrator can connect or change the gallery.</p>}
      {settings?.canLink && (
        <div className="mt-6 max-w-xl space-y-4">
          <div className="space-y-3 rounded-xl bg-mist-50 p-4">
            {!settings.fotoowlEventId && !["REVIEW", "CREATING"].includes(settings.fotoowlSyncStatus) && <Button type="button" onClick={createGallery} disabled={saving || loading || !settings.configured || !settings.startDate}><Plus className="h-4 w-4" />{saving ? "Connecting…" : "Create & connect gallery"}</Button>}
            <FotoowlSyncButton onSynced={() => load(search, page)} />
            <p className="text-xs text-ink-500">Already created a gallery in FotoOwl? Choose it below to connect it to this event, or sync to import new galleries as event drafts.</p>
          </div>
          <form onSubmit={e => { e.preventDefault(); void load(search); }} className="flex gap-2">
            <label className="flex-1"><span className="sr-only">Search FotoOwl galleries</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search FotoOwl galleries" className="w-full rounded-xl border border-mist-200 px-3 py-2 text-sm text-ink-900" /></label>
            <Button type="submit" disabled={loading || !settings.configured}><Search className="h-4 w-4" /><span>Search</span></Button>
          </form>
          <label className="block text-sm font-medium text-ink-800">Connected FotoOwl gallery
            <select value={selected} onChange={e => { setSelected(e.target.value); setSaved(false); }} disabled={loading || saving} className="mt-2 w-full rounded-xl border border-mist-200 bg-white px-3 py-2.5 text-sm">
              <option value="">Photo search disabled</option>
              {selected && !settings.galleries.some(g => String(g.id) === selected) && <option value={selected}>Connected gallery {selected}</option>}
              {settings.galleries.map(g => <option key={g.id} value={g.id} disabled={g.expired}>{g.name} · {g.id}{g.date ? ` · ${g.date}` : ""}{g.expired ? " (expired)" : ""}</option>)}
            </select>
          </label>
          {(page > 0 || settings.hasMore) && <div className="flex gap-3 text-sm"><button type="button" disabled={loading || page === 0} onClick={() => void load(search, page - 1)}>Previous</button><span>Page {page + 1}</span><button type="button" disabled={loading || !settings.hasMore} onClick={() => void load(search, page + 1)}>Next</button></div>}
          {!settings.endDate && <p className="text-sm text-amber-800">Set the event end time in Details before photo search can open.</p>}
          <Button type="button" onClick={save} disabled={loading || saving || (!!selected && (!settings.configured || !settings.endDate))}><Save className="h-4 w-4" />{saving ? "Saving..." : "Save gallery"}</Button>
        </div>
      )}
      {!settings && !loading && <Button type="button" onClick={() => void load()}>Try again</Button>}
    </section>
  );
}
