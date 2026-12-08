"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Gift, Trophy, Plus, Trash2, Copy, Check, Download, ExternalLink,
  Users, CalendarClock, AlertCircle, Play, Square, Save, ImageIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";
import { newPrizeId, type LuckyDrawPrize, type DrawTheme, EMPTY_DRAW_THEME } from "@/lib/lucky-draw";
import { LOGO_IMAGE_SPEC, BACKGROUND_IMAGE_SPECS } from "@/lib/activity-form";
import { BackgroundSlot } from "@/components/admin/ActivityFormPanel";
import { WinnersReveal } from "@/components/public/WinnersReveal";

type DrawDetail = {
  id: string;
  name: string;
  code: string;
  status: "SCHEDULED" | "DRAWN" | "STOPPED";
  drawAt: string;
  drawnAt: string | null;
  verifiedOnly: boolean;
  prizes: LuckyDrawPrize[];
  theme: DrawTheme;
  winnerSlots: number;
  form: { id: string; name: string; code: string };
  responseCount: number;
  eligibleCount: number;
  winners: { id: string; mobile: string; prizeId: string; prizeTitle: string; position: number }[];
};

function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const ist = new Date(d.getTime() + (330 + d.getTimezoneOffset()) * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${ist.getFullYear()}-${pad(ist.getMonth() + 1)}-${pad(ist.getDate())}T${pad(ist.getHours())}:${pad(ist.getMinutes())}`;
}

export default function LuckyDrawPage() {
  const params = useParams<{ id: string }>();
  const [draw, setDraw] = useState<DrawDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/lucky-draws/${params.id}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.draw) {
        if (res.status === 404) setNotFound(true);
        else setLoadError(data?.error || "Could not load this draw.");
        return;
      }
      setLoadError(null);
      setDraw(data.draw);
    } catch {
      setLoadError("Could not load this draw — check your connection and try again.");
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- editable setup ----
  const [name, setName] = useState("");
  const [drawAt, setDrawAt] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [prizes, setPrizes] = useState<LuckyDrawPrize[]>([]);
  const [theme, setTheme] = useState<DrawTheme>(EMPTY_DRAW_THEME);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!draw) return;
    setName(draw.name);
    setDrawAt(toLocalInputValue(draw.drawAt));
    setVerifiedOnly(draw.verifiedOnly);
    setPrizes(draw.prizes);
    setTheme(draw.theme);
  }, [draw]);

  const drawn = !!draw?.drawnAt;
  const stopped = draw?.status === "STOPPED";

  const dirty =
    !!draw &&
    (name !== draw.name ||
      drawAt !== toLocalInputValue(draw.drawAt) ||
      verifiedOnly !== draw.verifiedOnly ||
      JSON.stringify(prizes) !== JSON.stringify(draw.prizes) ||
      JSON.stringify(theme) !== JSON.stringify(draw.theme));

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/admin/lucky-draws/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          // IST wall-clock from the picker, stated explicitly rather than
          // left to the server to infer.
          drawAt: drawAt ? `${drawAt}:00+05:30` : undefined,
          verifiedOnly,
          // Prizes are frozen server-side once drawn; don't send them then.
          ...(drawn ? {} : { prizes }),
          // Artwork stays editable even after the draw.
          theme,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Could not save.");
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(next: "STOPPED" | "SCHEDULED") {
    await fetch(`/api/admin/lucky-draws/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    await load();
  }

  // ---- conduct ----
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [conducting, setConducting] = useState(false);
  const [conductError, setConductError] = useState<string | null>(null);
  const [result, setResult] = useState<{ winnerCount: number; shortfall: number } | null>(null);

  async function conduct() {
    setConducting(true);
    setConductError(null);
    try {
      const res = await fetch(`/api/admin/lucky-draws/${params.id}/conduct`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setConductError(data.error || "Could not conduct the draw.");
        return;
      }
      setConfirmOpen(false);
      setResult({ winnerCount: data.winnerCount, shortfall: data.shortfall });
      await load();
    } finally {
      setConducting(false);
    }
  }

  const [copied, setCopied] = useState(false);
  const publicUrl = draw && typeof window !== "undefined" ? `${window.location.origin}/d/${draw.code}` : "";

  if (notFound) return <div className="py-20 text-center text-sm text-ink-500">Lucky draw not found.</div>;
  if (loadError) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <button onClick={load} className="mt-4 rounded-lg border border-mist-200 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50">
          Try again
        </button>
      </div>
    );
  }
  if (!draw) return <div className="py-20 text-center text-sm text-ink-500">Loading draw…</div>;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/on-ground-activities" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to On Ground Activities
        </Link>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">{draw.name}</h1>
              <Badge tone={stopped ? "danger" : drawn ? "live" : "gold"}>
                {stopped ? "Stopped" : drawn ? "Drawn" : "Scheduled"}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-ink-500">
              Drawing from{" "}
              <Link href={`/admin/on-ground-activities/forms/${draw.form.id}`} className="font-medium text-brand-600 hover:underline">
                {draw.form.name}
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!drawn && (
              <Button onClick={() => { setConfirmOpen(true); setConductError(null); }} disabled={prizes.length === 0 || dirty}>
                <Play className="h-4 w-4" /> Conduct Draw
              </Button>
            )}
            {stopped ? (
              <Button variant="secondary" onClick={() => setStatus("SCHEDULED")}>Reopen Link</Button>
            ) : (
              <Button variant="secondary" onClick={() => setStatus("STOPPED")}>
                <Square className="h-4 w-4" /> Stop Link
              </Button>
            )}
          </div>
        </div>
        {dirty && !drawn && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" /> Save your changes before conducting the draw.
          </p>
        )}
      </div>

      {result && (
        <div className="rounded-xl border border-success/30 bg-success/5 p-4 text-sm text-ink-800">
          Draw complete — {result.winnerCount} winner{result.winnerCount === 1 ? "" : "s"} picked.
          {result.shortfall > 0 && (
            <span className="text-ink-600">
              {" "}
              {result.shortfall} prize slot{result.shortfall === 1 ? "" : "s"} went unfilled: there weren&apos;t
              enough eligible responses.
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={Users} label="Responses" value={draw.responseCount} />
        <Stat icon={Users} label="Eligible" value={draw.eligibleCount} />
        <Stat icon={Trophy} label="Prize Slots" value={draw.winnerSlots} />
        <Stat icon={Gift} label="Winners" value={draw.winners.length} />
      </div>

      {/* ---- setup ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
          <CalendarClock className="h-4 w-4 text-ink-500" /> Draw Setup
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-ink-600">Draw Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-600">Draw Date &amp; Time (IST)</label>
            <input
              type="datetime-local"
              value={drawAt}
              onChange={(e) => setDrawAt(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 px-3.5 text-sm focus:border-ink-400 focus:outline-none"
            />
          </div>
        </div>
        <div className="mt-4 flex items-start justify-between gap-4 rounded-xl border border-mist-200 p-4">
          <div>
            <p className="text-sm font-medium text-ink-800">Only OTP-verified responses</p>
            <p className="mt-0.5 text-xs text-ink-500">
              Leave off to draw from every response. Turning it on excludes anyone whose number wasn&apos;t verified.
            </p>
          </div>
          <Toggle checked={verifiedOnly} onChange={setVerifiedOnly} disabled={drawn} />
        </div>
      </div>

      {/* ---- prizes ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
              <Trophy className="h-4 w-4 text-ink-500" /> Prizes
            </h3>
            <p className="mt-1 text-xs text-ink-500">
              {drawn
                ? "Locked — prizes can't change after the draw has run."
                : "What's on offer, and how many people win each one. Entrants see this on the draw page."}
            </p>
          </div>
          {!drawn && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPrizes([...prizes, { id: newPrizeId(), title: "", winnerCount: 1, description: "" }])}
            >
              <Plus className="h-3.5 w-3.5" /> Add Prize
            </Button>
          )}
        </div>

        <div className="mt-4 space-y-2.5">
          {prizes.length === 0 && (
            <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-6 text-center text-xs text-ink-500">
              No prizes yet. Add one to start.
            </p>
          )}
          {prizes.map((prize, index) => (
            <div key={prize.id} className="rounded-xl border border-mist-200 p-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Input
                  placeholder="Prize name, e.g. iPad Air"
                  value={prize.title}
                  disabled={drawn}
                  onChange={(e) => {
                    const next = prizes.slice();
                    next[index] = { ...prize, title: e.target.value };
                    setPrizes(next);
                  }}
                  className="flex-1"
                />
                <div className="flex items-center gap-2">
                  <label className="whitespace-nowrap text-xs text-ink-600">Winners</label>
                  <input
                    type="number"
                    min={1}
                    value={prize.winnerCount}
                    disabled={drawn}
                    onChange={(e) => {
                      const next = prizes.slice();
                      next[index] = { ...prize, winnerCount: Math.max(1, Number(e.target.value) || 1) };
                      setPrizes(next);
                    }}
                    className="h-10 w-20 rounded-lg border border-mist-200 px-3 text-sm focus:border-ink-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                {!drawn && (
                  <button
                    type="button"
                    onClick={() => setPrizes(prizes.filter((_, i) => i !== index))}
                    className="shrink-0 rounded-lg p-2 text-ink-500 hover:bg-danger/10 hover:text-danger"
                    aria-label="Remove prize"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Input
                placeholder="Short description (optional) — shown to entrants"
                value={prize.description}
                disabled={drawn}
                onChange={(e) => {
                  const next = prizes.slice();
                  next[index] = { ...prize, description: e.target.value };
                  setPrizes(next);
                }}
                className="mt-2.5"
              />
            </div>
          ))}
        </div>
      </div>

      {/* ---- draw images ---- */}
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
          <ImageIcon className="h-4 w-4 text-ink-500" /> Draw Images
        </h3>
        <p className="mt-1 text-xs text-ink-500">
          Custom artwork for the public draw page (/d/{draw.code}). Leave blank to fall back to the linked
          form&apos;s images. Editable any time — even after the draw.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <BackgroundSlot
            uploadEndpoint="/api/admin/activity-form/media"
            spec={LOGO_IMAGE_SPEC}
            url={theme.logo.url}
            fit="contain"
            onChange={(url) => setTheme((t) => ({ ...t, logo: { enabled: !!url, url } }))}
          />
          <BackgroundSlot
            uploadEndpoint="/api/admin/activity-form/media"
            spec={BACKGROUND_IMAGE_SPECS.web}
            url={theme.background.webUrl}
            onChange={(url) =>
              setTheme((t) => ({
                ...t,
                background: { ...t.background, webUrl: url, enabled: !!(url || t.background.mobileUrl) },
              }))
            }
          />
          <BackgroundSlot
            uploadEndpoint="/api/admin/activity-form/media"
            spec={BACKGROUND_IMAGE_SPECS.mobile}
            url={theme.background.mobileUrl}
            onChange={(url) =>
              setTheme((t) => ({
                ...t,
                background: { ...t.background, mobileUrl: url, enabled: !!(t.background.webUrl || url) },
              }))
            }
          />
        </div>
      </div>

      {/* ---- winners ---- */}
      {drawn && (
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink-900">
            <Gift className="h-4 w-4 text-ink-500" /> Winners
          </h3>
          <p className="mt-1 text-xs text-ink-500">
            Revealed one at a time, same as the public page — but with full numbers here.
          </p>
          <div className="mt-4">
            <WinnersReveal
              winners={draw.winners.map((w) => ({
                id: w.id,
                display: w.mobile,
                prizeTitle: w.prizeTitle,
                position: w.position,
                winnerCount: draw.prizes.find((p) => p.id === w.prizeId)?.winnerCount ?? 1,
              }))}
            />
          </div>
        </div>
      )}

      {/* ---- share ---- */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_auto]">
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-ink-900">Draw Link</h3>
          <p className="mt-1 text-xs text-ink-500">
            Sent to everyone who fills in the form. It never expires — use Stop Link above to close it.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-mist-50 px-3.5 py-2.5 font-mono text-xs text-ink-700">{publicUrl}</code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(publicUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {
                  /* clipboard blocked — the link is on screen to copy by hand */
                }
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open
            </a>
          </div>
        </div>

        <div className="rounded-xl2 border border-mist-200 bg-white p-5 text-center lg:w-64">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/admin/lucky-draws/${params.id}/qrcode`}
            alt={`QR code for ${draw.name}`}
            className="mx-auto h-40 w-40 rounded-lg border border-mist-200"
          />
          <a
            href={`/api/admin/lucky-draws/${params.id}/qrcode?download=1`}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
          >
            <Download className="h-3.5 w-3.5" /> Download PNG
          </a>
        </div>
      </div>

      <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl2 border border-mist-200 bg-white/95 p-4 backdrop-blur">
        {saveError && <p className="mr-auto text-xs text-danger">{saveError}</p>}
        {!saveError && saved && <p className="mr-auto text-xs text-success">Saved.</p>}
        {!saveError && !saved && dirty && <p className="mr-auto text-xs text-ink-500">Unsaved changes.</p>}
        <Button onClick={save} loading={saving} disabled={!dirty}>
          <Save className="h-4 w-4" /> Save
        </Button>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Conduct the Draw">
        <p className="text-sm text-ink-600">
          {draw.eligibleCount} eligible response{draw.eligibleCount === 1 ? "" : "s"} for {draw.winnerSlots} prize
          slot{draw.winnerSlots === 1 ? "" : "s"}. Winners are picked at random and published on the draw page
          immediately.
        </p>
        <p className="mt-2 text-sm font-medium text-ink-800">This can only be done once — it can&apos;t be undone or re-rolled.</p>
        {draw.eligibleCount < draw.winnerSlots && (
          <p className="mt-3 rounded-lg border border-gold-400/30 bg-gold-400/10 p-3 text-xs text-ink-700">
            There are fewer eligible responses than prize slots, so some prizes will go unclaimed.
          </p>
        )}
        {conductError && <p className="mt-3 text-xs text-danger">{conductError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button onClick={conduct} loading={conducting}>
            <Play className="h-4 w-4" /> Conduct Draw
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-mist-200 bg-white p-4 text-center">
      <Icon className="mx-auto h-4 w-4 text-ink-500" />
      <p className="mt-1.5 text-lg font-semibold text-ink-900">{value}</p>
      <p className="text-[11px] text-ink-500">{label}</p>
    </div>
  );
}
