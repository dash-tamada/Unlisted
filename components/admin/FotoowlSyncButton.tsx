"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function FotoowlSyncButton({ onSynced }: { onSynced?: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function sync() {
    setBusy(true); setMessage(""); setFailed(false);
    try {
      const response = await fetch("/api/admin/fotoowl/sync", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not sync events.");
      const connected = data.imported + data.connected + data.recovered;
      setMessage(`${data.imported} event ${data.imported === 1 ? "draft" : "drafts"} added · ${connected} ${connected === 1 ? "gallery" : "galleries"} connected.${data.hasMore ? " More events remain; sync again to continue." : " Sync complete."}${data.needsReview ? ` ${data.needsReview} connection(s) need attention in Photos.` : ""}`);
      await onSynced?.();
    } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : "Could not connect. Try again."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <Button type="button" variant="secondary" onClick={sync} disabled={busy}><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />{busy ? "Syncing FotoOwl…" : "Sync FotoOwl now"}</Button>
    {message && <p role={failed ? "alert" : "status"} className={`max-w-lg text-sm ${failed ? "text-red-700" : "text-ink-600"}`}>{message}</p>}
  </div>;
}
