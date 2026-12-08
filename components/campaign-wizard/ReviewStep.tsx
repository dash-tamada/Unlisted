"use client";

import { useState } from "react";
import { Check, Copy, Download, Share2, AlertCircle } from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";

export function ReviewStep({
  campaignId,
  code,
  name,
  isLive,
  onGoLiveChange,
  summary,
}: {
  campaignId: string;
  code: string;
  name: string;
  isLive: boolean;
  onGoLiveChange: (live: boolean) => Promise<{ ok: boolean; error?: string }>;
  summary: {
    hasStart: boolean;
    hasLanding: boolean;
    hasMusic: boolean;
    type: "QUIZ" | "SPIN_WHEEL";
    questionCount: number;
    hasWheelImage: boolean;
    segmentCount: number;
  };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const publicUrl = typeof window !== "undefined" ? `${window.location.origin}/campaign/${code}` : `/campaign/${code}`;

  async function handleToggle(next: boolean) {
    setBusy(true);
    setError(null);
    const res = await onGoLiveChange(next);
    if (!res.ok) setError(res.error || "Something went wrong.");
    setBusy(false);
  }

  function copyLink() {
    navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function shareLink() {
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url: publicUrl });
      } catch {
        // user cancelled — no-op
      }
    } else {
      copyLink();
    }
  }

  const checklist =
    summary.type === "SPIN_WHEEL"
      ? [
          { label: "Campaign Name", done: !!name },
          { label: "Starting Screen", done: summary.hasStart },
          { label: "Static Landing Screen", done: summary.hasLanding },
          { label: "Wheel Image", done: summary.hasWheelImage },
          { label: "Wheel Rewards", done: summary.segmentCount > 0 },
        ]
      : [
          { label: "Campaign Name", done: !!name },
          { label: "Starting Screen", done: summary.hasStart },
          { label: "Static Landing Screen", done: summary.hasLanding },
          { label: "Quiz Questionnaire", done: summary.questionCount > 0 },
        ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-base font-semibold text-ink-900">Review &amp; Go Live</h3>
        <p className="mt-1 text-sm text-ink-500">Confirm everything looks right, then publish your campaign.</p>
      </div>

      <div className="rounded-xl2 border border-mist-200 p-5">
        <ul className="space-y-2.5">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2.5 text-sm">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full ${
                  item.done ? "bg-success/10 text-success" : "bg-mist-200 text-ink-500"
                }`}
              >
                {item.done ? <Check className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
              </span>
              <span className={item.done ? "text-ink-900" : "text-ink-500"}>{item.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-500">
          {summary.hasMusic ? "Background music will play automatically on the landing screen." : "No background music uploaded — the landing page will remain silent."}
        </p>
      </div>

      <div className="rounded-xl2 border border-mist-200 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-ink-900">Go Live</p>
            <p className="text-xs text-ink-500">
              {isLive ? "This campaign is live and publicly accessible." : "Turn on to generate the public link and QR code."}
            </p>
          </div>
          <Toggle checked={isLive} onChange={handleToggle} disabled={busy} />
        </div>

        {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}

        {isLive && (
          <div className="mt-5 flex flex-col items-center gap-4 rounded-xl bg-mist-50 p-5 sm:flex-row sm:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/campaigns/${campaignId}/qrcode`}
              alt="Campaign QR Code"
              className="h-40 w-40 rounded-xl border border-mist-200 bg-white p-2 shadow-soft"
            />
            <div className="flex-1 space-y-3">
              <div>
                <p className="text-xs font-medium text-ink-500">Campaign URL</p>
                <p className="mt-0.5 break-all font-mono text-sm text-ink-900">{publicUrl}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={copyLink}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Link"}
                </Button>
                <a href={`/api/campaigns/${campaignId}/qrcode?download=1`} download>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> Download QR
                  </Button>
                </a>
                <Button variant="secondary" size="sm" onClick={shareLink}>
                  <Share2 className="h-3.5 w-3.5" /> Share
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
