"use client";

import { useState } from "react";
import { AlertCircle, Check, Save } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { MediaUploadStep } from "@/components/campaign-wizard/MediaUploadStep";
import { EventDetailsFields, EventDetailsValue } from "@/components/campaign-wizard/EventDetailsFields";

export type DetailsCampaign = {
  id: string;
  name: string;
  eventBannerUrl: string | null;
  spotlightImageUrl: string | null;
  eventDescription: string | null;
  venue: string | null;
  venueLink: string | null;
  city: string | null;
  organizerName: string | null;
  startDate: string | null;
  endDate: string | null;
  eventDetailBannerUrl: string | null;
  durationLabel: string | null;
  ageGroup: string | null;
  language: string | null;
  genre: string | null;
  bestSuitedFor: string | null;
  tags: string[] | null;
  isPaid: boolean;
  priceAmount: number | null;
  fillingFast: boolean;
  category: string | null;
};

function toDateTimeInputValue(d: string | null): string {
  if (!d) return "";
  // datetime-local wants "YYYY-MM-DDTHH:mm" in local time; slicing the ISO
  // string works for values this app writes (no timezone gymnastics needed
  // since everything here is entered/read in the same browser locale).
  const date = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The always-visible "what shows up on the storefront" section of Manage
 *  Campaign — name, image, description, venue, dates. These are the same
 *  fields collected during Quick Create; this is where they're edited
 *  afterward. Independent of whether Competition, Walk-in, or Event
 *  Registration are turned on. */
export function CampaignDetailsPanel({
  campaign,
  onSaved,
}: {
  campaign: DetailsCampaign;
  onSaved: () => void;
}) {
  const [name, setName] = useState(campaign.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState(campaign.eventBannerUrl);
  const [spotlightImageUrl, setSpotlightImageUrl] = useState(campaign.spotlightImageUrl);
  const [description, setDescription] = useState(campaign.eventDescription || "");
  const [venue, setVenue] = useState(campaign.venue || "");
  const [venueLink, setVenueLink] = useState(campaign.venueLink || "");
  const [city, setCity] = useState(campaign.city || "");
  const [organizerName, setOrganizerName] = useState(campaign.organizerName || "");
  const [startDate, setStartDate] = useState(toDateTimeInputValue(campaign.startDate));
  const [endDate, setEndDate] = useState(toDateTimeInputValue(campaign.endDate));
  const [details, setDetails] = useState<EventDetailsValue>({
    detailBannerUrl: campaign.eventDetailBannerUrl,
    durationLabel: campaign.durationLabel || "",
    ageGroup: campaign.ageGroup || "",
    language: campaign.language || "",
    genre: campaign.genre || "",
    bestSuitedFor: campaign.bestSuitedFor || "",
    tags: campaign.tags || [],
    isPaid: campaign.isPaid,
    priceAmount: campaign.priceAmount != null ? String(campaign.priceAmount) : "",
    fillingFast: campaign.fillingFast,
    category: campaign.category || "",
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    setNameError(null);
    setDateError(null);
    if (name.trim().length < 3) {
      setNameError("Event name must be at least 3 characters.");
      return;
    }
    if (!startDate) {
      setDateError("Enter the event's start date & time — this is what decides whether it shows as Live, Upcoming, or Past.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }
    if (!venueLink.trim()) {
      setError("Venue Link is required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          eventBannerUrl: bannerUrl,
          spotlightImageUrl,
          eventDescription: description.trim() || null,
          venue: venue.trim() || null,
          venueLink: venueLink.trim() || null,
          city: city.trim() || null,
          organizerName: organizerName.trim() || null,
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save.");
        return;
      }
      // Re-sync the date inputs from what the server actually persisted,
      // not just what we sent — this panel's startDate/endDate state was
      // otherwise only ever set once on mount (useState's initializer
      // doesn't re-run when the parent later passes a fresh `campaign`
      // prop after its own refetch), so a stale value could keep showing
      // here even after a successful save until the whole page remounted.
      if (data.campaign) {
        setStartDate(toDateTimeInputValue(data.campaign.startDate));
        setEndDate(toDateTimeInputValue(data.campaign.endDate));
      }
      setSaved(true);
      onSaved();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-5">
      <h3 className="font-display text-sm font-semibold text-ink-900">Storefront Details</h3>
      <p className="mt-1 text-xs text-ink-500">
        What shows up on the public storefront listing and event details page.
      </p>

      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Event Name</label>
        <Input value={name} onChange={(e) => setName(e.target.value)} error={nameError || undefined} />
      </div>

      <div className="mt-4">
        <MediaUploadStep
          campaignId={campaign.id}
          kind="eventBanner"
          title="Events Image"
          description="Shown on event cards across the site — Upcoming/Past rows, Scenes Worthy, the /events grid. Also the fallback for the two images below if left blank there."
          existingUrl={bannerUrl}
          existingType={bannerUrl ? "IMAGE" : null}
          onUploaded={(url) => setBannerUrl(url)}
        />
      </div>

      <div className="mt-4">
        <MediaUploadStep
          campaignId={campaign.id}
          kind="spotlightImage"
          title="Spotlight Image"
          description="Shown on the homepage Spotlight carousel — usually a clean photo without baked-in title text, since the card already overlays the event name."
          existingUrl={spotlightImageUrl}
          existingType={spotlightImageUrl ? "IMAGE" : null}
          onUploaded={(url) => setSpotlightImageUrl(url)}
        />
      </div>

      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-medium text-ink-600">
          Description <span className="text-danger">*</span>
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What is this event about?"
          rows={3}
          className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Venue</label>
          <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. ASBL Spire, Kokapet" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">City</label>
          <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Hyderabad" />
        </div>
      </div>

      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-medium text-ink-600">
          Venue Link <span className="text-danger">*</span>
        </label>
        <Input
          value={venueLink}
          onChange={(e) => setVenueLink(e.target.value)}
          placeholder="e.g. https://maps.app.goo.gl/... (sent to buyers in the WhatsApp ticket confirmation)"
        />
      </div>

      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-medium text-ink-600">Organizer</label>
        <Input value={organizerName} onChange={(e) => setOrganizerName(e.target.value)} placeholder="Who's organizing this event?" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      <div className="mt-5 border-t border-mist-200 pt-5">
        <h3 className="font-display text-sm font-semibold text-ink-900">Event Details Page</h3>
        <p className="mt-1 text-xs text-ink-500">
          What shows up on the event details page when someone taps the listing.
        </p>
        <div className="mt-4">
          <EventDetailsFields campaignId={campaign.id} value={details} onChange={setDetails} />
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="mt-5 flex justify-end border-t border-mist-200 pt-4">
        <Button onClick={handleSave} loading={saving} variant={saved ? "secondary" : "primary"}>
          {saved ? (
            <>
              <Check className="h-4 w-4" /> Saved
            </>
          ) : (
            <>
              <Save className="h-4 w-4" /> Save Details
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
