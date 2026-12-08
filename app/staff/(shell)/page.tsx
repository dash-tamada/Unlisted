"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, QrCode, Users, ShieldCheck, Gift } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

type StaffCampaign = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  walkInEnabled: boolean;
  eventRegistrationEnabled: boolean;
  giftCounterEnabled: boolean;
  walkInCount: number;
  registrationCount: number;
  rewardClaimCount: number;
};

export default function StaffDashboardPage() {
  const [campaigns, setCampaigns] = useState<StaffCampaign[] | null>(null);

  useEffect(() => {
    fetch("/api/staff/campaigns")
      .then((r) => r.json())
      .then((d) => setCampaigns(d.campaigns || []))
      .catch(() => setCampaigns([]));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">Your Events</h1>
        <p className="mt-1 text-sm text-ink-500">Events you're assigned to work the desk or scanner for.</p>
      </div>

      {!campaigns ? (
        <div className="py-16 text-center text-sm text-ink-500">Loading…</div>
      ) : campaigns.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-16 text-center">
          <p className="text-sm text-ink-500">You haven't been assigned to any events yet.</p>
          <p className="mt-1 text-xs text-ink-400">Ask an admin to assign you from the event's detail page.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => (
            <div key={c.id} className="rounded-xl2 border border-mist-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink-900">{c.name}</p>
                  <p className="font-mono text-xs text-ink-500">{c.code}</p>
                </div>
                <Badge tone={c.status === "LIVE" ? "live" : "draft"}>{c.status === "LIVE" ? "Live" : "Draft"}</Badge>
              </div>

              {!c.walkInEnabled && !c.eventRegistrationEnabled && !c.giftCounterEnabled ? (
                <p className="mt-3 text-xs text-ink-500">No tools enabled for this event yet.</p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {c.walkInEnabled && (
                    <Link href={`/staff/${c.id}/walkin`}>
                      <Button variant="secondary" size="sm" className="w-full">
                        <Users className="h-3.5 w-3.5" /> Walk-in Desk
                      </Button>
                    </Link>
                  )}
                  {c.eventRegistrationEnabled && (
                    <Link href={`/staff/${c.id}/scan`}>
                      <Button variant="secondary" size="sm" className="w-full">
                        <QrCode className="h-3.5 w-3.5" /> QR Scanner
                      </Button>
                    </Link>
                  )}
                  {c.eventRegistrationEnabled && (
                    <Link href={`/staff/${c.id}/registrations`}>
                      <Button variant="secondary" size="sm" className="w-full">
                        <ShieldCheck className="h-3.5 w-3.5" /> Registrations
                      </Button>
                    </Link>
                  )}
                  {c.giftCounterEnabled && (
                    <Link href={`/staff/${c.id}/rewards`}>
                      <Button variant="secondary" size="sm" className="w-full">
                        <Gift className="h-3.5 w-3.5" /> Gift Counter
                      </Button>
                    </Link>
                  )}
                </div>
              )}

              <div className="mt-3 flex gap-4 text-[11px] text-ink-500">
                {c.walkInEnabled && (
                  <span className="flex items-center gap-1">
                    <ClipboardList className="h-3 w-3" /> {c.walkInCount} walk-ins
                  </span>
                )}
                {c.eventRegistrationEnabled && (
                  <span className="flex items-center gap-1">
                    <QrCode className="h-3 w-3" /> {c.registrationCount} registered
                  </span>
                )}
                {c.giftCounterEnabled && (
                  <span className="flex items-center gap-1">
                    <Gift className="h-3 w-3" /> {c.rewardClaimCount} gift codes issued
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
