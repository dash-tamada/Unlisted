"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Camera, Download, Loader2, LockKeyhole, RefreshCw, Smartphone, Ticket, X } from "lucide-react";
import { LoginModal } from "@/components/public/LoginModal";
import { FACE_CONSENT_TEXT, FACE_CONSENT_VERSION, type MatchedPhoto } from "@/lib/fotoowl-shared";

type State = { tickets: { id: string; uniqueCode: string }[]; ticketId: string; expiresAt: string; hasSearch: boolean; photos: MatchedPhoto[]; hasMore: boolean; pending?: boolean; profilePhotoUrl: string | null };
const button = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-glass-stroke px-4 py-2.5 text-sm font-medium text-on-surface disabled:opacity-50";

export function FaceSearchGallery({ code, eventName }: { code: string; eventName: string }) {
  const [state, setState] = useState<State | null>(null);
  const [photos, setPhotos] = useState<MatchedPhoto[]>([]);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const ticketDialog = useRef<HTMLDialogElement>(null);
  const [ticketRequired, setTicketRequired] = useState(false);
  const [ticketAccessDenied, setTicketAccessDenied] = useState(false);
  const generation = useRef({ value: 0 }).current;
  const endpoint = `/api/public/campaigns/${encodeURIComponent(code)}/face-search`;

  useEffect(() => {
    if (ticketRequired) ticketDialog.current?.showModal();
    else ticketDialog.current?.close();
    if (!ticketRequired) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [ticketRequired]);

  const load = useCallback(async (ticketId = "", nextPage = 0) => {
    const request = ++generation.value;
    setLoading(true); setError("");
    if (nextPage === 0) setPhotos([]);
    try {
      const response = await fetch(`${endpoint}?${new URLSearchParams({ ticketId, page: String(nextPage) })}`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (request !== generation.value) return;
      setSignInRequired(response.status === 401);
      setTicketRequired(data?.code === "TICKET_REQUIRED");
      setTicketAccessDenied(data?.code === "TICKET_REQUIRED");
      if (!response.ok) { if (nextPage === 0) setState(null); throw new Error(data?.error || "Could not load your photos. Please try again."); }
      if (!data || !Array.isArray(data.tickets) || !Array.isArray(data.photos) || typeof data.ticketId !== "string" || !Number.isFinite(Date.parse(data.expiresAt))) {
        if (nextPage === 0) setState(null);
        throw new Error("The photo response could not be read. Please try again.");
      }
      setState(data); setPage(nextPage);
      setPhotos(previous => nextPage === 0 ? data.photos : [...previous, ...data.photos.filter((p: MatchedPhoto) => !previous.some(q => q.id === p.id))]);
    } catch (err) { if (request === generation.value) setError(err instanceof Error ? err.message : "Could not connect. Please try again."); }
    finally { if (request === generation.value) setLoading(false); }
  }, [endpoint, generation]);

  useEffect(() => { void load(); return () => { generation.value++; }; }, [load, generation]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (!state?.profilePhotoUrl || !consent || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const form = new FormData();
      form.append("ticketId", state.ticketId); form.append("consent", "true"); form.append("consentVersion", FACE_CONSENT_VERSION);
      const response = await fetch(endpoint, { method: "POST", body: form });
      const data = await response.json().catch(() => null);
      setTicketRequired(data?.code === "TICKET_REQUIRED");
      setTicketAccessDenied(data?.code === "TICKET_REQUIRED");
      if (!response.ok || !data?.success) throw new Error(data?.error || "Could not search. Please try again.");
      await load(state.ticketId);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not connect. Please try again."); }
    finally { setBusy(false); }
  }

  async function withdraw() {
    if (!window.confirm("Turn off face search and remove your saved searches on UNLISTEDD? This applies to all your events. Contact the organiser to request deletion from FotoOwl.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) throw new Error(data?.error || "Could not turn off photo search.");
      generation.value++; setPhotos([]); setState(s => s ? { ...s, hasSearch: false, pending: false } : s); setConsent(false); setNotice(data.message);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not connect."); }
    finally { setBusy(false); }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-glass-stroke bg-surface-container-low p-5 sm:p-7">
        <div className="flex items-center gap-3"><Camera className="h-7 w-7 text-primary" /><h2 className="font-editorial text-2xl text-on-surface">Find your pics</h2></div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-on-surface-variant">We'll use your profile photo to find your moments from this event. Photos are available to ticket holders for 15 days after the event ends.</p>
        {state?.expiresAt && <p className="mt-2 text-xs text-on-surface-variant">Access until {new Date(state.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST</p>}
        {error && !ticketAccessDenied && <p role={signInRequired ? "status" : "alert"} className={signInRequired ? "mt-4 text-sm text-on-surface-variant" : "mt-4 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-on-surface"}>{error}</p>}
        {ticketAccessDenied && <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-glass-stroke bg-surface-container p-4"><p className="flex items-center gap-2 text-sm text-on-surface-variant"><Ticket className="h-4 w-4 shrink-0 text-primary" />Use your booking account to unlock your photos.</p><button type="button" onClick={() => setTicketRequired(true)} className={secondary}>Verify my ticket<ArrowRight className="h-4 w-4" /></button></div>}
        {notice && <p role="status" className="mt-4 text-sm text-on-surface-variant">{notice}</p>}
        {signInRequired && <button type="button" className={`${button} mt-5`} onClick={() => setLoginOpen(true)}>Sign in to find your pics</button>}
        {loading && <p role="status" className="mt-5 flex items-center gap-2 text-sm text-on-surface-variant"><Loader2 className="h-4 w-4 animate-spin" />Loading your gallery...</p>}
        {state && state.tickets.length > 1 && <label className="mt-5 block max-w-md text-sm text-on-surface">Choose your ticket<select disabled={loading || busy} value={state.ticketId} onChange={e => { setState(null); setConsent(false); void load(e.target.value); }} className="mt-2 block w-full rounded-xl border border-glass-stroke bg-surface-container px-3 py-3 text-on-surface">{state.tickets.map(t => <option key={t.id} value={t.id}>Ticket {t.uniqueCode}</option>)}</select></label>}
        {state && !state.hasSearch && !state.pending && !loading && (
          <form onSubmit={search} className="mt-6 max-w-xl space-y-5">
            {state.profilePhotoUrl ? <div className="flex items-center gap-4"><Image src={state.profilePhotoUrl} unoptimized width={112} height={112} alt="Your profile photo used for face search" className="h-28 w-28 rounded-xl object-cover" /><div><p className="text-sm font-medium text-on-surface">Your profile photo</p><p className="mt-1 text-xs text-on-surface-variant">Use a clear photo showing only your face.</p><Link href="/account" className="mt-2 inline-block text-sm text-primary underline">Update profile photo</Link></div></div>
              : <div role="status" className="rounded-xl border border-glass-stroke p-4"><p className="text-sm text-on-surface">Add a profile photo so we can find your pics.</p><Link href="/account" className={`${secondary} mt-3`}>Add profile photo</Link><p className="mt-2 text-xs text-on-surface-variant">After saving your photo, return here and select Check for photos.</p></div>}
            <label className="flex items-start gap-3 text-sm leading-relaxed text-on-surface-variant"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-primary" /><span>{FACE_CONSENT_TEXT}</span></label>
            <button type="submit" className={button} disabled={!state.profilePhotoUrl || !consent || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}{busy ? "Finding your pics..." : "Find your pics"}</button>
          </form>
        )}
        {state?.pending && <p role="status" className="mt-5 text-sm text-on-surface-variant">Your search is processing. Check again shortly. If it stays here, contact the organiser.</p>}
        {!ticketAccessDenied && (state?.hasSearch || state?.pending || (!loading && !signInRequired)) && <button type="button" disabled={loading || busy} className={`${secondary} mt-5`} onClick={() => void load(state?.ticketId)}><RefreshCw className="h-4 w-4" />Check for photos</button>}
        {state?.hasSearch && !photos.length && !loading && <p role="status" className="mt-4 text-sm text-on-surface-variant">No matches yet. Photos may still be processing or being uploaded by the organiser. Check again in a few minutes.</p>}
      </div>
      {photos.length > 0 && <div><h3 className="mb-4 font-editorial text-xl text-on-surface">Your moments</h3><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{photos.map(photo => <article key={photo.id} className="overflow-hidden rounded-xl border border-glass-stroke bg-surface-container">
        <a href={photo.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><Image src={photo.url} unoptimized width={400} height={400} alt={photo.name} className="aspect-square w-full object-cover transition-opacity hover:opacity-80" /></a>
        <div className="p-3"><p className="truncate text-xs text-on-surface-variant">{photo.name}</p>{photo.downloadUrl && <a href={photo.downloadUrl} download target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Download className="h-4 w-4" />Download</a>}</div>
      </article>)}</div></div>}
      {state?.hasMore && <button type="button" className={secondary} disabled={loading || busy} onClick={() => void load(state.ticketId, page + 1)}>Load more photos</button>}
      {state && !ticketAccessDenied && <div className="border-t border-glass-stroke pt-4"><button type="button" disabled={busy || loading} onClick={withdraw} className="text-xs text-on-surface-variant underline underline-offset-4">Turn off photo search for my account</button><p className="mt-2 text-xs text-on-surface-variant">This removes saved searches from UNLISTEDD. For deletion from FotoOwl, contact the event organiser.</p></div>}
      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} onSignedIn={() => { setLoginOpen(false); setSignInRequired(false); void load(); }} />
      <dialog ref={ticketDialog} onClose={() => setTicketRequired(false)} aria-labelledby="ticket-required-title" aria-describedby="ticket-required-description"
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] overflow-y-auto rounded-[28px] border border-glass-stroke bg-surface-container-lowest p-0 text-on-surface shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
        <div className="relative overflow-hidden px-6 pb-6 pt-8 sm:px-8 sm:pb-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-primary/10 to-transparent" />
          <button type="button" aria-label="Close ticket verification" onClick={() => setTicketRequired(false)} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><X className="h-5 w-5" /></button>
          <div className="relative">
            <div aria-hidden="true" className="mb-5 flex h-16 w-16 -rotate-6 items-center justify-center rounded-[20px] border border-primary/15 bg-primary/10 text-primary"><Ticket className="h-8 w-8" strokeWidth={1.5} /></div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Your event. Your memories.</p>
            <h2 id="ticket-required-title" className="font-editorial text-[28px] leading-tight tracking-tight sm:text-[32px]">Your photos are<br />one ticket away.</h2>
            <p id="ticket-required-description" className="mt-3 text-sm leading-6 text-on-surface-variant">We couldn't find a ticket on this account. Sign in with the phone number you used to book.</p>
            <div className="my-6 flex items-center gap-3 rounded-2xl border border-dashed border-glass-stroke bg-surface-container-low px-4 py-3.5">
              <Camera aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">Photo access</p><p className="mt-1 text-sm font-semibold leading-5">{eventName}</p></div>
            </div>
            <button type="button" className={`${button} min-h-12 w-full transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`} onClick={() => { setTicketRequired(false); setLoginOpen(true); }}><Smartphone className="h-4 w-4" />Sign in with booking number<ArrowRight className="ml-auto h-4 w-4" /></button>
            <button type="button" onClick={() => setTicketRequired(false)} className="mt-2 min-h-11 w-full rounded-xl text-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Maybe later</button>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] leading-4 text-on-surface-variant"><LockKeyhole aria-hidden="true" className="h-3 w-3 shrink-0" />Event photo search is for ticket holders only.</p>
          </div>
        </div>
      </dialog>
    </section>
  );
}
