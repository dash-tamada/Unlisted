"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CampaignWizard, WizardCampaign } from "@/components/campaign-wizard/CampaignWizard";

export default function EditCampaignPage() {
  const params = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<WizardCampaign | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    fetch(`/api/campaigns/${params.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.campaign) {
          setNotFound(true);
          return;
        }
        const c = data.campaign;
        setCampaign({
          id: c.id,
          name: c.name,
          code: c.code,
          status: c.status,
          type: c.type ?? "QUIZ",
          startMediaUrl: c.startMediaUrl,
          startMediaType: c.startMediaType,
          startDurationSeconds: c.startDurationSeconds,
          landingMediaUrl: c.landingMediaUrl,
          landingMediaType: c.landingMediaType,
          musicUrl: c.musicUrl,
          musicDurationSeconds: c.musicDurationSeconds ?? null,
          questionCount: c._count?.questions ?? c.questions?.length ?? 0,
          wheelImageUrl: c.wheelImageUrl ?? null,
          wheelSegments: c.wheelSegments ?? null,
          maxParticipants: c.maxParticipants ?? null,
          externalScreenEnabled: c.externalScreenEnabled ?? false,
          logoUrl: c.logoUrl ?? null,
          organizerName: c.organizerName ?? null,
          subtitle: c.subtitle ?? null,
          description: c.description ?? null,
          themeColor: c.themeColor ?? null,
          ctaText: c.ctaText ?? null,
          category: c.category ?? null,
          venue: c.venue ?? null,
          estimatedMinutes: c.estimatedMinutes ?? null,
          startDate: c.startDate ?? null,
          endDate: c.endDate ?? null,
          prizes: c.prizes ?? null,
          rules: c.rules ?? null,
          faq: c.faq ?? null,
          footerLinks: c.footerLinks ?? null,
        });
      })
      .catch(() => setNotFound(true));
  }, [params.id]);

  if (notFound) {
    return <div className="py-20 text-center text-sm text-ink-500">Event not found.</div>;
  }

  if (!campaign) {
    return <div className="py-20 text-center text-sm text-ink-500">Loading event…</div>;
  }

  return <CampaignWizard mode="edit" initialCampaign={campaign} />;
}
