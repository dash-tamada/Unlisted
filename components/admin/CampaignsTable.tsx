"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Pencil, Trash2, BarChart3, QrCode, Link2, Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Toggle";
import type { CampaignSummary } from "./CampaignCard";

function IconAction({
  href,
  download,
  onClick,
  title,
  disabled,
  children,
}: {
  href?: string;
  download?: boolean;
  onClick?: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const cls =
    "flex h-8 w-8 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-mist-100 hover:text-ink-900 disabled:opacity-30 disabled:pointer-events-none";
  if (href) {
    return (
      <a href={href} download={download} title={title} className={cls}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" title={title} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

function CampaignRow({
  campaign,
  onDelete,
  onGoLiveChange,
}: {
  campaign: CampaignSummary;
  onDelete: (id: string) => void;
  onGoLiveChange: (id: string, live: boolean) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const publicUrl =
    typeof window !== "undefined" ? `${window.location.origin}/campaign/${campaign.code}` : `/campaign/${campaign.code}`;

  async function handleToggle(next: boolean) {
    setBusy(true);
    try {
      await onGoLiveChange(campaign.id, next);
    } finally {
      setBusy(false);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <tr className="border-b border-mist-100 last:border-0 hover:bg-mist-50/60">
      <td className="py-3 pl-4 pr-3">
        <Link
          href={`/admin/events/${campaign.id}/edit`}
          className="block truncate text-sm font-medium text-ink-900 hover:text-brand-600"
        >
          {campaign.name}
        </Link>
        <div className="mt-0.5 flex items-center gap-1.5">
          <p className="font-mono text-[11px] text-ink-500">{campaign.code}</p>
          {campaign.type === "SPIN_WHEEL" && <Badge tone="gold">Wheel</Badge>}
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-3">
        <Badge tone={campaign.status === "LIVE" ? "live" : "draft"}>
          {campaign.status === "LIVE" ? "Live" : "Draft"}
        </Badge>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-sm text-ink-600 tabular-nums">{campaign.participantCount}</td>
      <td className="whitespace-nowrap px-3 py-3 text-sm text-ink-600 tabular-nums">{campaign.questionCount}</td>
      <td className="whitespace-nowrap px-3 py-3 text-sm text-ink-600">
        {format(new Date(campaign.createdAt), "dd MMM yyyy")}
      </td>
      <td className="whitespace-nowrap px-3 py-3">
        <Toggle checked={campaign.status === "LIVE"} onChange={handleToggle} disabled={busy} />
      </td>
      <td className="whitespace-nowrap py-3 pl-3 pr-4">
        <div className="flex items-center justify-end gap-0.5">
          <Link href={`/admin/events/${campaign.id}/edit`}>
            <IconAction title="Edit">
              <Pencil className="h-4 w-4" />
            </IconAction>
          </Link>
          <Link href={`/admin/events/${campaign.id}/results`}>
            <IconAction title="Results">
              <BarChart3 className="h-4 w-4" />
            </IconAction>
          </Link>
          <IconAction href={`/api/campaigns/${campaign.id}/qrcode?download=1`} download title="Download QR code">
            <QrCode className="h-4 w-4" />
          </IconAction>
          <IconAction onClick={copyLink} disabled={campaign.status !== "LIVE"} title="Copy public link">
            {copied ? <Check className="h-4 w-4 text-success" /> : <Link2 className="h-4 w-4" />}
          </IconAction>
          <IconAction onClick={() => onDelete(campaign.id)} title="Delete event">
            <Trash2 className="h-4 w-4" />
          </IconAction>
        </div>
      </td>
    </tr>
  );
}

export function CampaignsTable({
  campaigns,
  onDelete,
  onGoLiveChange,
}: {
  campaigns: CampaignSummary[];
  onDelete: (id: string) => void;
  onGoLiveChange: (id: string, live: boolean) => Promise<void> | void;
}) {
  return (
    <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="border-b border-mist-200 text-xs font-medium uppercase tracking-wide text-ink-500">
              <th className="py-3 pl-4 pr-3 font-medium">Event</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Participants</th>
              <th className="px-3 py-3 font-medium">Questions</th>
              <th className="px-3 py-3 font-medium">Created</th>
              <th className="px-3 py-3 font-medium">Go Live</th>
              <th className="py-3 pl-3 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => (
              <CampaignRow key={c.id} campaign={c} onDelete={onDelete} onGoLiveChange={onGoLiveChange} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
