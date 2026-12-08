"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { Lock, Maximize2, Minimize2, Radio } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { cn } from "@/lib/cn";

/**
 * Public, no-login Live Dashboard link (see app/api/public/campaigns/[code]/
 * live-dashboard/{route,verify/route}.ts) — counts only, never the
 * checked-in/not-checked-in attendee lists that the admin tab shows.
 * Gated by a short access code the admin panel issues alongside the link
 * (Campaign.liveDashboardAccessCode); a correct code earns a signed,
 * short-lived polling token (lib/live-dashboard-token.ts) that this page
 * keeps in sessionStorage so a refresh doesn't ask again for the rest of
 * the tab's session.
 *
 * Styled with the storefront's own Material tokens (bg-surface, on-surface,
 * primary-container, etc. — see components/public/EventModalOverlay.tsx)
 * rather than the admin ink/mist palette, and reuses <StorefrontHeader />
 * so it reads as part of the public site, not the admin panel — the
 * fullscreen toggle hides that header (and everything else but the counts),
 * mirroring the wheel-display screen's own fullscreen pattern.
 */

const POLL_MS = 5000;
const TOKEN_HEADER = "x-ld-token";

type RegistrationSummary = { total: number; checkedIn: number; balance: number; pending: number; rejected: number };
type TicketTypeSummary = { id: string; name: string; booked: number; checkedIn: number; balance: number };
type TicketSummary = { totals: { booked: number; checkedIn: number; balance: number }; ticketTypes: TicketTypeSummary[] };

type CountsResponse = {
  campaignName: string;
  eventType: "TICKETED" | "REGISTRATION";
  generatedAt: string;
  registration: RegistrationSummary | null;
  tickets: TicketSummary | null;
};

type PageStatus = "loading" | "not_enabled" | "code_required" | "ready" | "error";

function tokenStorageKey(code: string) {
  return `ld_token_${code}`;
}

function readStoredToken(code: string): string | null {
  try {
    return sessionStorage.getItem(tokenStorageKey(code));
  } catch {
    return null;
  }
}

function writeStoredToken(code: string, token: string | null) {
  try {
    if (token) sessionStorage.setItem(tokenStorageKey(code), token);
    else sessionStorage.removeItem(tokenStorageKey(code));
  } catch {
    // sessionStorage can throw in a locked-down webview — the page still
    // works, it just asks for the code again on refresh.
  }
}

export default function PublicLiveDashboardPage() {
  const params = useParams<{ code: string }>();
  const code = (params.code || "").toUpperCase();
  const containerRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<PageStatus>("loading");
  const [counts, setCounts] = useState<CountsResponse | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<Date | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [codeInput, setCodeInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  const inFlight = useRef(false);

  const fetchCounts = useCallback(async () => {
    if (inFlight.current) return;
    const token = tokenRef.current;
    if (!token) return;
    inFlight.current = true;
    try {
      const res = await fetch(`/api/public/campaigns/${code}/live-dashboard`, {
        headers: { [TOKEN_HEADER]: token },
        cache: "no-store",
      });
      if (res.status === 404) {
        setStatus("not_enabled");
        return;
      }
      if (res.status === 401) {
        // Token missing/expired/invalidated (code regenerated, or the
        // dashboard was turned off) — the only correct move is to ask again.
        tokenRef.current = null;
        writeStoredToken(code, null);
        setStatus("code_required");
        return;
      }
      if (!res.ok) return; // 429/5xx: transient, keep showing the last good counts
      const data = (await res.json()) as CountsResponse;
      setCounts(data);
      setLastFetchedAt(new Date());
      setStatus("ready");
    } catch {
      // Network hiccup — keep the last counts on screen rather than clearing them.
    } finally {
      inFlight.current = false;
    }
  }, [code]);

  // On mount: pick up a still-valid token from this tab's earlier visit,
  // otherwise ask for the code.
  useEffect(() => {
    if (!code) return;
    const stored = readStoredToken(code);
    if (stored) {
      tokenRef.current = stored;
      fetchCounts();
    } else {
      setStatus((s) => (s === "loading" ? "code_required" : s));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  useEffect(() => {
    if (status !== "ready") return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") fetchCounts();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") fetchCounts();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, fetchCounts]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!codeInput.trim() || verifying) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch(`/api/public/campaigns/${code}/live-dashboard/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeInput.trim() }),
      });
      const data = await res.json().catch(() => ({}) as { token?: string; error?: string });
      if (!res.ok || !data.token) {
        if (res.status === 404) setStatus("not_enabled");
        else setVerifyError(data.error || "Incorrect code.");
        return;
      }
      tokenRef.current = data.token;
      writeStoredToken(code, data.token);
      setCodeInput("");
      await fetchCounts();
    } catch {
      setVerifyError("Could not reach the server — check your connection.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div ref={containerRef} className="flex min-h-dvh flex-col bg-background">
      {!isFullscreen && <StorefrontHeader />}

      <button
        type="button"
        onClick={toggleFullscreen}
        aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
        className="fixed right-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-glass-stroke bg-surface/90 text-on-surface shadow-sm backdrop-blur transition-transform duration-quick ease-spring hover:scale-110"
      >
        {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </button>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        {status === "loading" && (
          <p className="text-body-md text-on-surface-variant">Loading…</p>
        )}

        {status === "not_enabled" && (
          <div className="w-full max-w-sm rounded-sheet border border-glass-stroke bg-surface p-8 text-center shadow-2xl">
            <p className="font-ui text-headline-sm text-on-surface">Live dashboard unavailable</p>
            <p className="mt-2 text-body-sm text-on-surface-variant">
              This event doesn&apos;t have a public live dashboard right now.
            </p>
          </div>
        )}

        {status === "code_required" && (
          <div className="w-full max-w-sm rounded-sheet border border-glass-stroke bg-surface p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-ui text-headline-sm text-on-surface">Enter Access Code</h1>
            <p className="mt-1 text-body-sm text-on-surface-variant">Ask the event organiser for the live dashboard code.</p>
            <form onSubmit={submitCode} className="mt-6 space-y-3">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().slice(0, 12))}
                placeholder="ACCESS CODE"
                autoFocus
                autoComplete="off"
                className="w-full rounded-xl border border-glass-stroke bg-surface-container px-4 py-3 text-center font-mono text-lg tracking-[0.3em] text-on-surface placeholder:text-on-surface-variant/40 placeholder:tracking-normal placeholder:text-sm focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
              />
              {verifyError && <p className="text-body-sm text-error">{verifyError}</p>}
              <button
                type="submit"
                disabled={verifying || !codeInput.trim()}
                className="w-full rounded-full bg-primary-container py-3 font-label-md text-label-md text-on-primary-container transition-colors hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {verifying ? "Checking…" : "View Live Dashboard"}
              </button>
            </form>
          </div>
        )}

        {status === "ready" && counts && (
          <div className="w-full max-w-3xl rounded-sheet border border-glass-stroke bg-surface p-6 shadow-2xl sm:p-8">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-ui text-headline-sm text-on-surface">{counts.campaignName}</p>
                <p className="text-body-sm text-on-surface-variant">Live check-in dashboard</p>
              </div>
              <div className="flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
                <Radio className="h-3.5 w-3.5" />
                Live
                {lastFetchedAt && (
                  <span className="text-on-surface-variant">· {formatDistanceToNow(lastFetchedAt, { addSuffix: true })}</span>
                )}
              </div>
            </div>

            <div className="space-y-8">
              {counts.registration && <RegistrationCounts summary={counts.registration} />}
              {counts.tickets && <TicketCounts summary={counts.tickets} />}
            </div>
          </div>
        )}

        {status === "error" && (
          <p className="text-body-md text-error">Something went wrong. Please refresh.</p>
        )}
      </div>
    </div>
  );
}

function StatTile({ label, value, tone }: { label: string; value: number; tone?: "accent" | "success" }) {
  return (
    <div className="rounded-card border border-glass-stroke bg-surface-container p-4 text-center">
      <p
        className={cn(
          "font-ui text-headline-md tabular-nums",
          tone === "success" ? "text-success" : tone === "accent" ? "text-primary" : "text-on-surface"
        )}
      >
        {value.toLocaleString()}
      </p>
      <p className="mt-1 text-label-sm uppercase tracking-wide text-on-surface-variant">{label}</p>
    </div>
  );
}

function RegistrationCounts({ summary }: { summary: RegistrationSummary }) {
  return (
    <section>
      <h2 className="mb-3 font-ui text-label-lg text-on-surface-variant">Registrations</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Registered" value={summary.total} tone="accent" />
        <StatTile label="Checked In" value={summary.checkedIn} tone="success" />
        <StatTile label="Balance" value={summary.balance} />
        <StatTile label="Pending" value={summary.pending} />
      </div>
    </section>
  );
}

function TicketCounts({ summary }: { summary: TicketSummary }) {
  return (
    <section>
      <h2 className="mb-3 font-ui text-label-lg text-on-surface-variant">Tickets</h2>
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Booked" value={summary.totals.booked} tone="accent" />
        <StatTile label="Checked In" value={summary.totals.checkedIn} tone="success" />
        <StatTile label="Balance" value={summary.totals.balance} />
      </div>

      {summary.ticketTypes.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-card border border-glass-stroke">
          {summary.ticketTypes.map((t, i) => (
            <div
              key={t.id}
              className={cn(
                "flex items-center justify-between gap-3 bg-surface-container px-4 py-3 text-body-sm",
                i > 0 && "border-t border-glass-stroke"
              )}
            >
              <span className="font-medium text-on-surface">{t.name}</span>
              <span className="flex gap-4 tabular-nums text-on-surface-variant">
                <span>
                  Booked <b className="text-on-surface">{t.booked}</b>
                </span>
                <span>
                  In <b className="text-success">{t.checkedIn}</b>
                </span>
                <span>
                  Bal <b className="text-on-surface">{t.balance}</b>
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
