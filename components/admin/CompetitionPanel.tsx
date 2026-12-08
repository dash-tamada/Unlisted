"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, BarChart3, HelpCircle, Disc3, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";

export type CompetitionCampaign = {
  id: string;
  type: "QUIZ" | "SPIN_WHEEL" | null;
  competitionEnabled: boolean;
  _count?: { participants: number; questions: number };
};

/** Competition (Quiz/Spin Wheel) is an optional add-on, off by default.
 *  Three states: off (just the toggle), on-but-never-configured (type is
 *  still null — show the Quiz/Wheel picker before anything else), and
 *  on-and-configured (the original stats + Edit Setup/Results view). */
export function CompetitionPanel({
  campaign,
  onToggle,
  onTypeChosen,
}: {
  campaign: CompetitionCampaign;
  onToggle: (next: boolean) => Promise<void> | void;
  onTypeChosen: (type: "QUIZ" | "SPIN_WHEEL") => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [pickedType, setPickedType] = useState<"QUIZ" | "SPIN_WHEEL">("QUIZ");

  async function handleToggle(next: boolean) {
    setBusy(true);
    try {
      await onToggle(next);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmType() {
    setChoosing(true);
    try {
      await onTypeChosen(pickedType);
    } finally {
      setChoosing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-xl2 border border-mist-200 bg-white p-5">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink-900">On Ground Activity</h3>
          <p className="mt-1 max-w-xl text-xs text-ink-500">
            An optional Quiz or Spin the Wheel experience for participants. An event can run without this — just a
            storefront listing, Walk-in Desk, and/or Event Registration.
          </p>
        </div>
        <Toggle checked={campaign.competitionEnabled} onChange={handleToggle} disabled={busy} />
      </div>

      {campaign.competitionEnabled && !campaign.type && (
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-ink-900">Choose an Activity Type</h4>
          <p className="mt-1 text-xs text-ink-500">This can't be changed once questions or wheel rewards are set up.</p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                {
                  value: "QUIZ" as const,
                  title: "Quiz",
                  description: "Participants answer multiple-choice questions and get a score.",
                  icon: HelpCircle,
                },
                {
                  value: "SPIN_WHEEL" as const,
                  title: "Spin the Wheel",
                  description: "Participants spin an uploaded wheel graphic and win a reward.",
                  icon: Disc3,
                },
              ]
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPickedType(opt.value)}
                className={`flex items-start gap-3 rounded-xl2 border p-4 text-left transition-colors ${
                  pickedType === opt.value
                    ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-400/30"
                    : "border-mist-200 hover:border-mist-300 hover:bg-mist-50/60"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    pickedType === opt.value ? "bg-brand-500 text-white" : "bg-mist-100 text-ink-500"
                  }`}
                >
                  <opt.icon className="h-4.5 w-4.5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink-900">{opt.title}</span>
                  <span className="mt-0.5 block text-xs text-ink-500">{opt.description}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="mt-5 flex justify-end">
            <Button onClick={handleConfirmType} loading={choosing}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {campaign.competitionEnabled && campaign.type && (
        <div className="rounded-xl2 border border-mist-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-ink-900">
                {campaign.type === "SPIN_WHEEL" ? "Spin the Wheel" : "Quiz Competition"}
              </h3>
              <p className="mt-1 text-xs text-ink-500">
                The core participant experience — configured through the event editor.
              </p>
            </div>
            {campaign.type === "SPIN_WHEEL" && <Badge tone="gold">Wheel</Badge>}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-mist-50 p-4 text-center">
              <p className="text-[11px] text-ink-500">Participants</p>
              <p className="mt-1 text-lg font-semibold text-ink-900">{campaign._count?.participants ?? 0}</p>
            </div>
            <div className="rounded-xl bg-mist-50 p-4 text-center">
              <p className="text-[11px] text-ink-500">Questions</p>
              <p className="mt-1 text-lg font-semibold text-ink-900">{campaign._count?.questions ?? 0}</p>
            </div>
          </div>

          <div className="mt-5 flex gap-2">
            <Link href={`/admin/events/${campaign.id}/edit`}>
              <Button variant="secondary" size="sm">
                <Pencil className="h-3.5 w-3.5" /> Edit Setup
              </Button>
            </Link>
            <Link href={`/admin/events/${campaign.id}/results`}>
              <Button variant="secondary" size="sm">
                <BarChart3 className="h-3.5 w-3.5" /> View Results
              </Button>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
