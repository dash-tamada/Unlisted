"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StepIndicator } from "./StepIndicator";
import { MediaUploadStep } from "./MediaUploadStep";
import { EventDetailsFields, EMPTY_EVENT_DETAILS, EventDetailsValue } from "./EventDetailsFields";

const STEPS = ["Name", "Storefront Basics"];

/**
 * Replaces the old flow of dropping straight into the Quiz/Wheel wizard on
 * "Create Campaign". A campaign starts as just its public storefront
 * listing — image, description, venue, dates. Competition (Quiz/Spin
 * Wheel), Walk-in Data Collection, and Event Registration are all optional
 * add-ons switched on later from the Manage Campaign page.
 */
export function QuickCreateCampaign() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [campaignId, setCampaignId] = useState<string | null>(null);

  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [spotlightImageUrl, setSpotlightImageUrl] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [venue, setVenue] = useState("");
  // Mutually-exclusive at creation: TICKETED (Razorpay tickets, today's flow)
  // or REGISTRATION (free registration with the custom form builder).
  const [eventType, setEventType] = useState<"TICKETED" | "REGISTRATION">("TICKETED");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [details, setDetails] = useState<EventDetailsValue>(EMPTY_EVENT_DETAILS);

  async function handleNameNext() {
    if (name.trim().length < 3) {
      setNameError("Campaign name must be at least 3 characters.");
      return;
    }
    setNameError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNameError(data.error || "Could not create campaign.");
        return;
      }
      setCampaignId(data.campaign.id);
      setStep(1);
    } finally {
      setSaving(false);
    }
  }

  async function handleFinish() {
    if (!campaignId) return;
    if (!startDate) {
      setDateError("Enter the event's start date & time — this is what decides whether it shows as Live, Upcoming, or Past.");
      return;
    }
    setDateError(null);
    setSaving(true);
    try {
      const response = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          // A Registration event turns on the registration flow immediately so
          // its builder + public form are ready to configure.
          eventRegistrationEnabled: eventType === "REGISTRATION",
          eventBannerUrl: bannerUrl,
          spotlightImageUrl,
          eventDescription: description.trim() || null,
          venue: venue.trim() || null,
          startDate: startDate || null,
          endDate: endDate || null,
          eventDetailBannerUrl: details.detailBannerUrl,
          durationLabel: details.durationLabel.trim() || null,
          ageGroup: details.ageGroup.trim() || null,
          language: details.language.trim() || null,
          genre: details.genre.trim() || null,
          bestSuitedFor: details.bestSuitedFor.trim() || null,
          tags: details.tags,
          isPaid: details.isPaid,
          priceAmount: details.isPaid && details.priceAmount ? Number(details.priceAmount) : null,
          fillingFast: details.fillingFast,
          category: details.category || null,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        setDateError(data.error || "Could not save event details. Please try again.");
        return;
      }
      router.push(`/admin/events/${campaignId}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Create Campaign</h1>
        <p className="mt-1 text-sm text-ink-500">
          Set up the public storefront listing. You can add a Quiz/Spin Wheel, Walk-in Desk, or Event Registration
          afterward from Manage Campaign.
        </p>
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
                      onKeyDown={(e) => e.key === "Enter" && handleNameNext()}
                    />
                  </div>
                </div>
              )}

              {step === 1 && campaignId && (
                <div className="space-y-5">
                  <div>
                    <h3 className="font-display text-base font-semibold text-ink-900">Storefront Basics</h3>
                    <p className="mt-1 text-sm text-ink-500">
                      What shows up on the public storefront listing and event details page. Saving the start time also queues a connected FotoOwl gallery for your event photos.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-600">How do people join this event?</label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {([
                        { key: "TICKETED", title: "Tickets", desc: "Sell tickets with pricing, phases, and Razorpay checkout." },
                        { key: "REGISTRATION", title: "Registration", desc: "Free registration with a custom form you build — no payment." },
                      ] as const).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setEventType(opt.key)}
                          className={`rounded-xl border p-4 text-left transition-colors ${
                            eventType === opt.key
                              ? "border-brand-500 bg-brand-500/5 ring-2 ring-brand-400/30"
                              : "border-mist-200 bg-white hover:border-mist-300"
                          }`}
                        >
                          <p className="text-sm font-semibold text-ink-900">{opt.title}</p>
                          <p className="mt-1 text-xs text-ink-500">{opt.desc}</p>
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-500">You can configure the details after creating the event.</p>
                  </div>

                  <MediaUploadStep
                    campaignId={campaignId}
                    kind="eventBanner"
                    title="Events Image"
                    description="Shown on event cards across the site — Upcoming/Past rows, Scenes Worthy, the /events grid. Also the fallback for the two images below if left blank there."
                    existingUrl={bannerUrl}
                    existingType={bannerUrl ? "IMAGE" : null}
                    onUploaded={(url) => setBannerUrl(url)}
                  />

                  <MediaUploadStep
                    campaignId={campaignId}
                    kind="spotlightImage"
                    title="Spotlight Image"
                    description="Shown on the homepage Spotlight carousel — usually a clean photo without baked-in title text, since the card already overlays the event name."
                    existingUrl={spotlightImageUrl}
                    existingType={spotlightImageUrl ? "IMAGE" : null}
                    onUploaded={(url) => setSpotlightImageUrl(url)}
                  />

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-600">Description</label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="What is this event about?"
                      rows={3}
                      className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-600">Venue</label>
                    <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. ASBL Spire, Kokapet" />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-ink-600">
                        Event Date &amp; Time <span className="text-danger">*</span>
                      </label>
                      <Input
                        type="datetime-local"
                        value={startDate}
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          if (e.target.value) setDateError(null);
                        }}
                        error={dateError || undefined}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-ink-600">End date &amp; time</label>
                      <Input type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                    </div>
                  </div>

                  <div className="border-t border-mist-200 pt-5">
                    <h3 className="font-display text-base font-semibold text-ink-900">Event Details Page</h3>
                    <p className="mt-1 text-sm text-ink-500">
                      What shows up on the event details page when someone taps the listing.
                    </p>
                    <div className="mt-4">
                      <EventDetailsFields campaignId={campaignId} value={details} onChange={setDetails} />
                    </div>
                  </div>
                </div>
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
          {step === 0 ? (
            <Button onClick={handleNameNext} loading={saving}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={handleFinish} loading={saving}>
              <Check className="h-4 w-4" /> Create Campaign
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
