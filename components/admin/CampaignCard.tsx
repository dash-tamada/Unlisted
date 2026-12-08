"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEventDateIST } from "@/lib/ist-time";
import { motion } from "framer-motion";
import { Users, HelpCircle, Calendar, Trash2, QrCode, Link2, Check, LayoutGrid, ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";

export type CampaignSummary = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type?: "QUIZ" | "SPIN_WHEEL" | null;
  createdAt: string;
  participantCount: number;
  questionCount: number;
};

export function CampaignCard({
  campaign,
  index,
  onDelete,
  onGoLiveChange,
}: {
  campaign: CampaignSummary;
  index: number;
  onDelete: (id: string) => void;
  onGoLiveChange: (id: string, live: boolean) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // The storefront event/ticket-purchase page, not campaign.code's quiz/
  // spin-wheel start screen — QR Code and Copy Link exist so a customer can
  // land straight on "book tickets" for this event.
  const publicUrl = typeof window !== "undefined"
    ? `${window.location.origin}/campaign/${campaign.code}/event`
    : `/campaign/${campaign.code}/event`;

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
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.4) }}
      className="flex flex-col rounded-xl2 border border-mist-200/70 bg-white p-5 shadow-soft transition-shadow hover:shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/admin/events/${campaign.id}`} className="block truncate font-display text-[15px] font-semibold text-ink-900 hover:text-brand-600">
            {campaign.name}
          </Link>
          <p className="mt-0.5 font-mono text-xs text-ink-500">{campaign.code}</p>
        </div>
        <Badge tone={campaign.status === "LIVE" ? "live" : "draft"}>
          {campaign.status === "LIVE" ? "Live" : "Draft"}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-mist-50 p-3 text-center">
        <div>
          <p className="flex items-center justify-center gap-1 text-[11px] text-ink-500"><Users className="h-3 w-3" /> Participants</p>
          <p className="mt-1 text-sm font-semibold text-ink-900">{campaign.participantCount}</p>
        </div>
        <div>
          <p className="flex items-center justify-center gap-1 text-[11px] text-ink-500"><HelpCircle className="h-3 w-3" /> Questions</p>
          <p className="mt-1 text-sm font-semibold text-ink-900">{campaign.questionCount}</p>
        </div>
        <div>
          <p className="flex items-center justify-center gap-1 text-[11px] text-ink-500"><Calendar className="h-3 w-3" /> Created</p>
          <p className="mt-1 text-sm font-semibold text-ink-900">{formatEventDateIST(campaign.createdAt, "dd MMM")}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between rounded-xl border border-mist-200 px-3.5 py-2.5">
        <span className="text-xs font-medium text-ink-600">Go Live</span>
        <Toggle checked={campaign.status === "LIVE"} onChange={handleToggle} disabled={busy} />
      </div>

      <Link href={`/admin/events/${campaign.id}`} className="mt-4 block">
        <Button variant="primary" size="sm" className="w-full">
          <LayoutGrid className="h-3.5 w-3.5" /> Manage Event
        </Button>
      </Link>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {/* Every event — quiz/spin-wheel activity or plain ticketed — can
            carry ticket bookings, so this always opens that event's Orders
            view rather than the quiz-only Results page (still reachable
            directly at /admin/events/[id]/results for events that use it). */}
        <Link href={`/admin/events/${campaign.id}?tab=orders`}>
          <Button variant="secondary" size="sm" className="w-full">
            <ShoppingBag className="h-3.5 w-3.5" /> Bookings
          </Button>
        </Link>
        <a href={`/api/campaigns/${campaign.id}/storefront-qrcode?download=1`} download>
          <Button variant="ghost" size="sm" className="w-full">
            <QrCode className="h-3.5 w-3.5" /> QR Code
          </Button>
        </a>
        <Button variant="ghost" size="sm" className="w-full" onClick={copyLink} disabled={campaign.status !== "LIVE"}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy Link"}
        </Button>
      </div>

      <button
        onClick={() => onDelete(campaign.id)}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-danger/80 hover:bg-danger/5 hover:text-danger transition-colors"
      >
        <Trash2 className="h-3.5 w-3.5" /> Delete Event
      </button>
    </motion.div>
  );
}
