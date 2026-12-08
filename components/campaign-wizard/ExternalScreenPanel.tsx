"use client";

import { useEffect, useState } from "react";
import { Monitor, Copy, RefreshCw, Eye, ExternalLink, Loader2, Check, QrCode, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

type DisplaySession = { id: string; label: string | null; status: string; createdAt: string };

/** Wheel Setup's "External Screen Experience" management panel (spec
 *  sections 25/26/42) — lives inside WheelSetupStep.tsx, shown only while
 *  the campaign's externalScreenEnabled toggle is on. Deliberately
 *  self-contained: it fetches/creates/regenerates WheelDisplaySession rows
 *  directly against app/api/campaigns/[id]/wheel-display/* rather than
 *  threading session state through CampaignWizard, since nothing else in
 *  the wizard needs to know about it. */
export function ExternalScreenPanel({ campaignId, campaignCode }: { campaignId: string; campaignCode: string }) {
  const [sessions, setSessions] = useState<DisplaySession[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/campaigns/${campaignId}/wheel-display`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSessions(data.sessions || []);
      })
      .catch(() => {
        if (!cancelled) setSessions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  function screenUrl(sessionId: string) {
    return `${window.location.origin}/campaign/${campaignCode}/wheel-display/${sessionId}`;
  }

  async function createSession() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/wheel-display`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not open a display screen. Please try again.");
        return;
      }
      setSessions((prev) => [...(prev || []), data.session]);
    } catch {
      setError("Could not open a display screen. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  async function regenerate(sessionId: string) {
    setRegeneratingId(sessionId);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/wheel-display/${sessionId}/regenerate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not regenerate this screen's QR code.");
        return;
      }
      // The old session/QR is now dead — replace it in place with the new one.
      setSessions((prev) => (prev || []).map((s) => (s.id === sessionId ? data.session : s)));
    } catch {
      setError("Could not regenerate this screen's QR code.");
    } finally {
      setRegeneratingId(null);
    }
  }

  function copyLink(sessionId: string) {
    navigator.clipboard
      .writeText(screenUrl(sessionId))
      .then(() => {
        setCopiedId(sessionId);
        setTimeout(() => setCopiedId(null), 2000);
      })
      .catch(() => {});
  }

  return (
    <div className="rounded-lg border border-mist-200 bg-mist-50/50 p-4">
      <div className="flex items-center gap-2">
        <Monitor className="h-4 w-4 text-ink-500" />
        <p className="text-sm font-medium text-ink-900">External Screen Experience</p>
      </div>
      <p className="mt-1 text-xs text-ink-500">
        Open this screen on the TV, LED, or projector that will be used at the event. Each screen gets its own QR
        code — customers scan it with their phone to join and spin, and the same wheel spins live on both screens.
      </p>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {sessions === null ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-ink-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
        </div>
      ) : sessions.length === 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={createSession} loading={creating}>
            Open Display Screen
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-3.5 w-3.5" /> Preview
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {sessions.map((s, i) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-mist-200 bg-white px-3 py-2.5"
            >
              <span className="text-xs font-medium text-ink-700">{s.label || `Screen ${i + 1}`}</span>
              <span className="ml-auto flex flex-wrap gap-1.5">
                <a href={screenUrl(s.id)} target="_blank" rel="noopener noreferrer">
                  <Button type="button" size="sm" variant="secondary">
                    <ExternalLink className="h-3.5 w-3.5" /> Open
                  </Button>
                </a>
                <Button type="button" size="sm" variant="secondary" onClick={() => copyLink(s.id)}>
                  {copiedId === s.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === s.id ? "Copied" : "Copy Link"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => regenerate(s.id)}
                  loading={regeneratingId === s.id}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                </Button>
              </span>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" size="sm" variant="secondary" onClick={createSession} loading={creating}>
              + Add another screen
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setPreviewOpen(true)}>
              <Eye className="h-3.5 w-3.5" /> Preview
            </Button>
          </div>
        </div>
      )}

      <DisplayPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} />
    </div>
  );
}

const PREVIEW_STATES = [
  { key: "READY", label: "State 1 — Ready" },
  { key: "CONNECTED", label: "State 2 — Connected" },
  { key: "SPINNING", label: "State 3/4 — Spinning" },
  { key: "RESULT", label: "State 5 — Result" },
] as const;

/** Pure client-side, no backend involved at all — cycles through mock
 *  copies of the 4 display states so an Event Creator can see what the
 *  screen will look like before the event. Spec section 29: "do not count
 *  preview spins as actual customer entries or prizes" — trivially true
 *  here, since nothing real ever happens; there's no WheelDisplaySession,
 *  no Attempt, no prize inventory touched by this component at all. */
function DisplayPreviewModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setIndex(0);
      return;
    }
    const t = setInterval(() => setIndex((i) => (i + 1) % PREVIEW_STATES.length), 2200);
    return () => clearInterval(t);
  }, [open]);

  const current = PREVIEW_STATES[index];

  return (
    <Modal open={open} onClose={onClose} title="Display Screen Preview">
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl bg-ink-950 text-center text-white">
        {current.key === "READY" && (
          <>
            <QrCode className="h-14 w-14 text-white/80" />
            <p className="text-lg font-semibold">Scan to Spin</p>
            <p className="text-xs text-white/60">Scan the QR code with your phone to participate</p>
          </>
        )}
        {current.key === "CONNECTED" && (
          <>
            <div className="h-3 w-3 animate-pulse rounded-full bg-success" />
            <p className="text-lg font-semibold">Participant Connected</p>
            <p className="text-xs text-white/60">Complete the details on your phone to start the Spin Wheel</p>
          </>
        )}
        {current.key === "SPINNING" && (
          <>
            <Loader2 className="h-14 w-14 animate-spin text-white/80" />
            <p className="text-lg font-semibold">Spinning…</p>
          </>
        )}
        {current.key === "RESULT" && (
          <>
            <PartyPopper className="h-14 w-14 text-gold-400" />
            <p className="text-lg font-semibold">CONGRATULATIONS!</p>
            <p className="text-sm text-white/80">You Won a Free T-Shirt</p>
          </>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-ink-500">{current.label} — cycling automatically, mock data only.</p>
    </Modal>
  );
}
