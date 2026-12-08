"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Trash2, Save, HelpCircle, Disc3 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { StepIndicator } from "./StepIndicator";
import { MediaUploadStep } from "./MediaUploadStep";
import { MusicUploadStep } from "./MusicUploadStep";
import { QuizUploadStep } from "./QuizUploadStep";
import { WheelSetupStep, WheelSegment } from "./WheelSetupStep";
import { ReviewStep } from "./ReviewStep";
import { ContentStep, ContentData, Prize, FaqItem, FooterLink } from "./ContentStep";

export type WizardCampaign = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type: "QUIZ" | "SPIN_WHEEL";
  startMediaUrl: string | null;
  startMediaType: "IMAGE" | "VIDEO" | null;
  startDurationSeconds: number;
  landingMediaUrl: string | null;
  landingMediaType: "IMAGE" | "VIDEO" | null;
  musicUrl: string | null;
  musicDurationSeconds: number | null;
  questionCount: number;
  wheelImageUrl: string | null;
  wheelSegments: {
    label: string;
    spinsPerWin?: number;
    maxWinners?: number;
    requiresClaim?: boolean;
    /** Legacy relative-odds value, ignored since spinsPerWin replaced it. */
    weight?: number;
  }[] | null;
  maxParticipants: number | null;
  externalScreenEnabled: boolean;
  logoUrl: string | null;
  organizerName: string | null;
  subtitle: string | null;
  description: string | null;
  themeColor: string | null;
  ctaText: string | null;
  category: string | null;
  venue: string | null;
  estimatedMinutes: number | null;
  startDate: string | null;
  endDate: string | null;
  prizes: Prize[] | null;
  rules: string[] | null;
  faq: FaqItem[] | null;
  footerLinks: FooterLink[] | null;
};

/** A trimmed form value as a positive whole number, or undefined when it's
 *  blank or not a number at all. */
function positiveInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 1) return undefined;
  return Math.round(n);
}

function toWheelSegments(c: WizardCampaign): WheelSegment[] {
  // A segment saved before spinsPerWin existed only has `weight`, which no
  // longer means anything — it comes back as a blank rate, i.e. an ordinary
  // random slice, which is exactly how an all-weights-equal wheel behaved.
  return (c.wheelSegments || []).map((s) => ({
    label: s.label,
    spinsPerWin: s.spinsPerWin ? String(s.spinsPerWin) : "",
    maxWinners: s.maxWinners ? String(s.maxWinners) : "",
    requiresClaim: s.requiresClaim ? "1" : "",
  }));
}

function toDateTimeInputValue(d: string | null): string {
  if (!d) return "";
  const date = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toContentData(c: WizardCampaign): ContentData {
  return {
    organizerName: c.organizerName || "",
    subtitle: c.subtitle || "",
    description: c.description || "",
    themeColor: c.themeColor || "",
    ctaText: c.ctaText || "",
    category: c.category || "",
    venue: c.venue || "",
    estimatedMinutes: c.estimatedMinutes ? String(c.estimatedMinutes) : "",
    startDate: toDateTimeInputValue(c.startDate),
    endDate: toDateTimeInputValue(c.endDate),
    prizes: c.prizes || [],
    rules: (c.rules || []).map((value) => ({ value })),
    faq: c.faq || [],
    footerLinks: c.footerLinks || [],
  };
}

export function CampaignWizard({
  mode,
  initialCampaign,
}: {
  mode: "create" | "edit";
  initialCampaign?: WizardCampaign;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [campaign, setCampaign] = useState<WizardCampaign | null>(initialCampaign || null);
  const [name, setName] = useState(initialCampaign?.name || "");
  const [type, setType] = useState<"QUIZ" | "SPIN_WHEEL">(initialCampaign?.type || "QUIZ");

  async function handleNameNext() {
    if (name.trim().length < 3) {
      setNameError("Campaign name must be at least 3 characters.");
      return;
    }
    setNameError(null);
    setSaving(true);

    try {
      if (!campaign) {
        const res = await fetch("/api/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), type }),
        });
        const data = await res.json();
        if (!res.ok) {
          setNameError(data.error || "Could not create campaign.");
          return;
        }
        setCampaign({
          id: data.campaign.id,
          name: data.campaign.name,
          code: data.campaign.code,
          status: data.campaign.status,
          type: data.campaign.type ?? type,
          startMediaUrl: null,
          startMediaType: null,
          startDurationSeconds: data.campaign.startDurationSeconds ?? 4,
          landingMediaUrl: null,
          landingMediaType: null,
          musicUrl: null,
          musicDurationSeconds: null,
          questionCount: 0,
          wheelImageUrl: null,
          wheelSegments: null,
          maxParticipants: null,
          externalScreenEnabled: false,
          logoUrl: null,
          organizerName: null,
          subtitle: null,
          description: null,
          themeColor: null,
          ctaText: null,
          category: null,
          venue: null,
          estimatedMinutes: null,
          startDate: null,
          endDate: null,
          prizes: null,
          rules: null,
          faq: null,
          footerLinks: null,
        });
      } else {
        const patch: Record<string, unknown> = {};
        if (name.trim() !== campaign.name) patch.name = name.trim();
        if (type !== campaign.type) patch.type = type;
        if (Object.keys(patch).length) {
          await fetch(`/api/campaigns/${campaign.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          setCampaign({ ...campaign, name: name.trim(), type });
        }
      }
      setStep(1);
    } finally {
      setSaving(false);
    }
  }

  async function updateWheelSegments(segments: WheelSegment[], maxParticipants: string) {
    if (!campaign) return;
    const payload = {
      wheelSegments: segments
        .filter((s) => s.label.trim())
        .map((s) => {
          // positiveInt() rather than a bare Number(): a typo like "5o"
          // parses to NaN, and NaN survives Math.max/Math.round unchanged,
          // which would have shipped a NaN straight into the stored JSON.
          const spinsPerWin = positiveInt(s.spinsPerWin);
          const maxWinners = positiveInt(s.maxWinners);
          return {
            label: s.label.trim(),
            ...(spinsPerWin ? { spinsPerWin } : {}),
            ...(maxWinners ? { maxWinners } : {}),
            ...(s.requiresClaim === "1" ? { requiresClaim: true } : {}),
          };
        }),
      maxParticipants: positiveInt(maxParticipants) ?? null,
    };
    const res = await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(result.error || `Could not save (status ${res.status}).`);
    }
    setCampaign({ ...campaign, wheelSegments: result.campaign.wheelSegments, maxParticipants: result.campaign.maxParticipants });
  }

  // Dual-Screen Spin Wheel toggle — saves instantly on flip, same
  // optimistic-update pattern already used for competitionEnabled/
  // walkInEnabled/eventRegistrationEnabled elsewhere in this file, rather
  // than being gated behind Wheel Setup's own "Save Wheel Setup" button.
  async function updateExternalScreenEnabled(next: boolean) {
    if (!campaign) return;
    setCampaign({ ...campaign, externalScreenEnabled: next });
    const res = await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ externalScreenEnabled: next }),
    });
    if (!res.ok) {
      // Revert on failure so the toggle never silently lies about what's
      // actually saved.
      setCampaign({ ...campaign, externalScreenEnabled: !next });
    }
  }

  async function updateDuration(seconds: number) {
    if (!campaign) return;
    setCampaign({ ...campaign, startDurationSeconds: seconds });
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDurationSeconds: seconds }),
    });
  }

  async function updateMusicDuration(seconds: number | null) {
    if (!campaign) return;
    setCampaign({ ...campaign, musicDurationSeconds: seconds });
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ musicDurationSeconds: seconds }),
    });
  }

  async function updateContent(data: ContentData) {
    if (!campaign) return;
    const payload = {
      organizerName: data.organizerName.trim() || null,
      subtitle: data.subtitle.trim() || null,
      description: data.description.trim() || null,
      themeColor: data.themeColor.trim() || null,
      ctaText: data.ctaText.trim() || null,
      category: data.category.trim() || null,
      venue: data.venue.trim() || null,
      estimatedMinutes: data.estimatedMinutes ? Number(data.estimatedMinutes) : null,
      startDate: data.startDate || null,
      endDate: data.endDate || null,
      prizes: data.prizes.filter((p) => p.title.trim()),
      rules: data.rules.map((r) => r.value.trim()).filter(Boolean),
      faq: data.faq.filter((f) => f.question.trim()),
      footerLinks: data.footerLinks.filter((l) => l.label.trim() && l.url.trim()),
    };
    const res = await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(result.error || `Could not save (status ${res.status}).`);
    }
    setCampaign({
      ...campaign,
      organizerName: result.campaign.organizerName,
      subtitle: result.campaign.subtitle,
      description: result.campaign.description,
      themeColor: result.campaign.themeColor,
      ctaText: result.campaign.ctaText,
      category: result.campaign.category,
      venue: result.campaign.venue,
      estimatedMinutes: result.campaign.estimatedMinutes,
      startDate: result.campaign.startDate,
      endDate: result.campaign.endDate,
      prizes: result.campaign.prizes,
      rules: result.campaign.rules,
      faq: result.campaign.faq,
      footerLinks: result.campaign.footerLinks,
    });
  }

  async function handleGoLiveChange(live: boolean): Promise<{ ok: boolean; error?: string }> {
    if (!campaign) return { ok: false, error: "Campaign not ready." };
    const res = await fetch(`/api/campaigns/${campaign.id}/golive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goLive: live }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setCampaign({ ...campaign, status: data.campaign.status });
    return { ok: true };
  }

  async function handleDelete() {
    if (!campaign) return;
    await fetch(`/api/campaigns/${campaign.id}`, { method: "DELETE" });
    router.push("/admin/events");
  }

  function saveDraftAndExit() {
    router.push("/admin/events");
  }

  const stepValid = (() => {
    if (!campaign) return false;
    switch (step) {
      case 1:
        return !!campaign.startMediaUrl;
      case 2:
        return !!campaign.landingMediaUrl;
      case 5:
        return campaign.type === "SPIN_WHEEL"
          ? !!campaign.wheelImageUrl && (campaign.wheelSegments?.length || 0) > 0
          : campaign.questionCount > 0;
      default:
        return true;
    }
  })();

  const STEPS = [
    "Name",
    "Starting Screen",
    "Landing Screen",
    "Content",
    "Music",
    campaign?.type === "SPIN_WHEEL" ? "Wheel" : "Quiz",
    "Review",
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">
            {mode === "create" ? "Create Campaign" : "Edit Campaign"}
          </h1>
          <p className="mt-1 text-sm text-ink-500">A guided setup for your campaign experience.</p>
        </div>
        {campaign && (
          <Button variant="ghost" size="sm" onClick={() => setShowDeleteModal(true)} className="text-danger hover:bg-danger/5">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        )}
      </div>

      <div className="mb-8">
        <StepIndicator steps={STEPS} current={step} />
      </div>

      <Card>
        <CardBody className="pt-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            >
              {step === 0 && (
                <div>
                  <h3 className="font-display text-base font-semibold text-ink-900">Campaign Name</h3>
                  <p className="mt-1 text-sm text-ink-500">
                    Give your campaign a clear, recognizable name for your team.
                  </p>
                  <div className="mt-4">
                    <Input
                      autoFocus
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Summer Product Launch — Mumbai Roadshow"
                      error={nameError || undefined}
                    />
                  </div>

                  <div className="mt-6">
                    <label className="mb-2 block text-xs font-medium text-ink-600">Campaign Type</label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                          onClick={() => setType(opt.value)}
                          className={`flex items-start gap-3 rounded-xl2 border p-4 text-left transition-colors ${
                            type === opt.value
                              ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-400/30"
                              : "border-mist-200 hover:border-mist-300 hover:bg-mist-50/60"
                          }`}
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              type === opt.value ? "bg-brand-500 text-white" : "bg-mist-100 text-ink-500"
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
                    {campaign && campaign.type !== type && (
                      <p className="mt-2 text-xs text-gold-600">
                        Changing the campaign type won't delete existing questions or wheel setup — you can switch
                        back without losing anything you've already entered.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {step === 1 && campaign && (
                <div className="space-y-5">
                  <MediaUploadStep
                    campaignId={campaign.id}
                    kind="start"
                    title="Starting Screen"
                    description="The first screen shown when a participant opens the campaign. Upload an image or video."
                    existingUrl={campaign.startMediaUrl}
                    existingType={campaign.startMediaType}
                    onUploaded={(url, type) => setCampaign({ ...campaign, startMediaUrl: url, startMediaType: type })}
                  />
                  {campaign.startMediaType === "IMAGE" && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-ink-600">
                        Display duration (seconds)
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={campaign.startDurationSeconds}
                        onChange={(e) => updateDuration(Number(e.target.value) || 4)}
                        className="max-w-[140px]"
                      />
                      <p className="mt-1 text-xs text-ink-500">Default is 3–4 seconds before auto-redirecting.</p>
                    </div>
                  )}
                </div>
              )}

              {step === 2 && campaign && (
                <MediaUploadStep
                  campaignId={campaign.id}
                  kind="landing"
                  title="Landing Page Background"
                  description="Shown behind the campaign's landing page as its hero background. Add the rest of the page's content — name, description, rewards, rules — in the next step."
                  existingUrl={campaign.landingMediaUrl}
                  existingType={campaign.landingMediaType}
                  onUploaded={(url, type) => setCampaign({ ...campaign, landingMediaUrl: url, landingMediaType: type })}
                />
              )}

              {step === 3 && campaign && (
                <ContentStep
                  campaignId={campaign.id}
                  logoUrl={campaign.logoUrl}
                  onLogoUploaded={(url) => setCampaign({ ...campaign, logoUrl: url })}
                  initial={toContentData(campaign)}
                  onSave={updateContent}
                />
              )}

              {step === 4 && campaign && (
                <MusicUploadStep
                  campaignId={campaign.id}
                  existingUrl={campaign.musicUrl}
                  existingDurationSeconds={campaign.musicDurationSeconds}
                  onUploaded={(url) => setCampaign({ ...campaign, musicUrl: url })}
                  onRemoved={() => setCampaign({ ...campaign, musicUrl: null })}
                  onDurationChange={updateMusicDuration}
                />
              )}

              {step === 5 && campaign && campaign.type === "SPIN_WHEEL" && (
                <WheelSetupStep
                  campaignId={campaign.id}
                  campaignCode={campaign.code}
                  wheelImageUrl={campaign.wheelImageUrl}
                  onWheelImageUploaded={(url) => setCampaign({ ...campaign, wheelImageUrl: url })}
                  initialSegments={toWheelSegments(campaign)}
                  initialMaxParticipants={campaign.maxParticipants ? String(campaign.maxParticipants) : ""}
                  onSave={updateWheelSegments}
                  externalScreenEnabled={campaign.externalScreenEnabled}
                  onToggleExternalScreen={updateExternalScreenEnabled}
                />
              )}

              {step === 5 && campaign && campaign.type !== "SPIN_WHEEL" && (
                <QuizUploadStep
                  campaignId={campaign.id}
                  existingCount={campaign.questionCount}
                  onUploaded={(count) => setCampaign({ ...campaign, questionCount: count })}
                />
              )}

              {step === 6 && campaign && (
                <ReviewStep
                  campaignId={campaign.id}
                  code={campaign.code}
                  name={campaign.name}
                  isLive={campaign.status === "LIVE"}
                  onGoLiveChange={handleGoLiveChange}
                  summary={{
                    hasStart: !!campaign.startMediaUrl,
                    hasLanding: !!campaign.landingMediaUrl,
                    hasMusic: !!campaign.musicUrl,
                    type: campaign.type,
                    hasWheelImage: !!campaign.wheelImageUrl,
                    segmentCount: campaign.wheelSegments?.length || 0,
                    questionCount: campaign.questionCount,
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </CardBody>
      </Card>

      <div className="mt-6 flex items-center justify-between">
        <div>
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={saveDraftAndExit}>
            <Save className="h-4 w-4" /> Save Draft &amp; Exit
          </Button>
          {step === 0 ? (
            <Button onClick={handleNameNext} loading={saving}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : step < STEPS.length - 1 ? (
            <Button onClick={() => setStep(step + 1)} disabled={!stepValid}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => router.push("/admin/events")}>Done</Button>
          )}
        </div>
      </div>

      <Modal open={showDeleteModal} onClose={() => setShowDeleteModal(false)} title="Delete Campaign">
        <p className="text-sm text-ink-600">
          This will permanently delete this campaign along with its media, questions, participants, and results.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>
    </div>
  );
}
