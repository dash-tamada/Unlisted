"use client";

import { useState } from "react";
import { Save, Check, AlertCircle, Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { ListEditor } from "./ListEditor";
import { MediaUploadStep } from "./MediaUploadStep";
import { ExternalScreenPanel } from "./ExternalScreenPanel";
import { StaffAssignmentPanel } from "@/components/admin/StaffAssignmentPanel";

/**
 * Row shape for the reward list. Everything is a string because the list
 * editor edits raw form values; CampaignWizard#updateWheelSegments is what
 * coerces them into the numbers/booleans stored in Campaign.wheelSegments.
 *
 * `spinsPerWin` replaced the old `weight` (relative odds) field — organisers
 * think in "one in every fifty", not in probability ratios. `requiresClaim`
 * is "1" when the prize is handed over at a counter rather than won outright.
 */
export type WheelSegment = {
  label: string;
  spinsPerWin: string;
  maxWinners: string;
  requiresClaim: string;
};

export function WheelSetupStep({
  campaignId,
  campaignCode,
  wheelImageUrl,
  onWheelImageUploaded,
  initialSegments,
  initialMaxParticipants,
  onSave,
  externalScreenEnabled,
  onToggleExternalScreen,
}: {
  campaignId: string;
  campaignCode: string;
  wheelImageUrl: string | null;
  onWheelImageUploaded: (url: string) => void;
  initialSegments: WheelSegment[];
  initialMaxParticipants: string;
  onSave: (segments: WheelSegment[], maxParticipants: string) => Promise<void>;
  externalScreenEnabled: boolean;
  onToggleExternalScreen: (next: boolean) => Promise<void>;
}) {
  const [togglingExternalScreen, setTogglingExternalScreen] = useState(false);
  const [segments, setSegments] = useState<WheelSegment[]>(
    initialSegments.length ? initialSegments : []
  );
  const [maxParticipants, setMaxParticipants] = useState(initialMaxParticipants);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateSegments(items: WheelSegment[]) {
    setSaved(false);
    setSegments(items);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSave(segments, maxParticipants);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  // Any slice marked "collected at a counter" means someone has to physically
  // be there to hand prizes over, so the staff picker only appears once the
  // organiser has actually created that job for themselves.
  const hasCounterRewards = segments.some((s) => s.requiresClaim === "1");

  // Every slice on a fixed rate leaves the wheel with nowhere to land on the
  // spins in between — and something has to be awarded on every spin, so the
  // leftovers get shared out evenly and each reward goes out more often than
  // its rate promises. One blank slice absorbs them and makes the rates exact.
  const named = segments.filter((s) => s.label.trim());
  const everySliceRationed = named.length > 0 && named.every((s) => s.spinsPerWin.trim());

  return (
    <div className="space-y-7">
      <div>
        <h3 className="font-display text-base font-semibold text-ink-900">Spin the Wheel Setup</h3>
        <p className="mt-1 text-sm text-ink-500">
          Upload a wheel graphic that's already divided into equal slices, then list what each slice wins.
          Set how often each reward should go out — one in every fifty spins, say — and leave it blank for the
          slices that are just there to fill the gaps.
        </p>
        <div className="mt-3 rounded-lg border border-gold-400/30 bg-gold-400/10 px-3.5 py-3 text-xs text-ink-700">
          <p className="font-medium text-ink-900">Getting the order right matters — a wrong order means the
          wheel visually lands on one prize but a different one gets recorded.</p>
          <p className="mt-1.5">
            Picture the wheel as a clock. Add the reward for whichever slice sits in the 12–3 o'clock
            position first, then keep going clockwise (3–6, then 6–9, then 9–12). Use the ↑↓ arrows on each
            row below to reorder if you get it wrong — you don't have to delete and retype.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-mist-200 bg-white p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-ink-900">Display Wheel on External Screen</p>
            <p className="mt-1 text-xs text-ink-500">
              Let customers scan a QR code and spin from their phone while the same wheel is displayed live on an
              event screen (TV, LED, or projector).
            </p>
          </div>
          <Toggle
            checked={externalScreenEnabled}
            disabled={togglingExternalScreen}
            onChange={async (next) => {
              setTogglingExternalScreen(true);
              try {
                await onToggleExternalScreen(next);
              } finally {
                setTogglingExternalScreen(false);
              }
            }}
            label="Display Wheel on External Screen"
          />
        </div>
        {externalScreenEnabled && (
          <div className="mt-4">
            <ExternalScreenPanel campaignId={campaignId} campaignCode={campaignCode} />
          </div>
        )}
      </div>

      <MediaUploadStep
        campaignId={campaignId}
        kind="wheel"
        title="Wheel graphic"
        description="An image of the wheel itself (JPG or PNG), already divided into equal, evenly-spaced slices."
        existingUrl={wheelImageUrl}
        existingType={wheelImageUrl ? "IMAGE" : null}
        onUploaded={(url) => onWheelImageUploaded(url)}
      />

      <div>
        <p className="mb-2 text-xs font-medium text-ink-600">
          Rewards, starting from the 12–3 o'clock slice and continuing clockwise
        </p>
        <ListEditor
          items={segments}
          onChange={updateSegments}
          fields={[
            { key: "label", placeholder: "Reward, e.g. 20% Off Coupon" },
            { key: "spinsPerWin", placeholder: "One win in every … spins, e.g. 50 (blank = random)" },
            { key: "maxWinners", placeholder: "Max winners (optional, blank = unlimited)" },
            {
              key: "requiresClaim",
              type: "toggle",
              placeholder: "Collected at a counter",
              hint: "Shows the winner a QR code and a short code a few seconds after the wheel stops. Your team scans or types it in when they hand the prize over.",
            },
          ]}
          addLabel="Add slice"
          emptyItem={{ label: "", spinsPerWin: "", maxWinners: "", requiresClaim: "" }}
          emptyState="No slices added yet — add one row per slice on the wheel, in order."
          reorderable
        />
        <p className="mt-2 text-xs text-ink-500">
          Slices are assumed equal size around the wheel. Put a number in "One win in every … spins" to fix
          how often that reward goes out: 50 means exactly one person in every fifty spins gets it, spread
          randomly across those fifty rather than always landing on the fiftieth. Leave it blank and the slice
          simply joins the random pool — blank slices are what the wheel falls back to whenever no reward is
          due. Set "Max winners" to cap how many people can ever win that reward across the whole campaign
          (e.g. 3); once the cap is reached that slice stops being awarded, whatever its rate says, and spins
          are redistributed among the rest.
        </p>
      </div>

      {everySliceRationed && (
        <div className="flex items-start gap-2 rounded-lg border border-gold-400/40 bg-gold-400/10 px-3.5 py-3 text-xs text-ink-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          <p>
            <span className="font-medium text-ink-900">Every slice has a rate set.</span> The wheel has to land
            somewhere on each spin, so the spins left over between your rates get shared out evenly and every
            reward ends up going out more often than you asked for. Clear the rate on at least one slice — a
            "Better luck next time" or similar — and the rest will hit their numbers exactly.
          </p>
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-xs font-medium text-ink-600">
          Max total participants (optional)
        </label>
        <Input
          type="number"
          min={1}
          value={maxParticipants}
          onChange={(e) => {
            setSaved(false);
            setMaxParticipants(e.target.value);
          }}
          placeholder="e.g. 150 — leave blank for unlimited"
          className="max-w-xs"
        />
        <p className="mt-1.5 text-xs text-ink-500">
          Caps how many people can register for this campaign in total. Combine this with a reward's "Max
          winners" above to guarantee a limited reward only goes to a fraction of the crowd — e.g. 150 max
          participants with a reward capped at 3 winners means only 3 out of up to 150 people will ever get
          it. Once the total is reached, registration closes for everyone else.
        </p>
      </div>

      {hasCounterRewards && (
        <div className="rounded-lg border border-mist-200 bg-white p-4">
          <div className="flex items-start gap-2.5">
            <Gift className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
            <div>
              <p className="text-sm font-medium text-ink-900">Gift Counter staff</p>
              <p className="mt-1 text-xs text-ink-500">
                At least one slice is collected at a counter, so someone needs to be there to hand the prizes
                over. Anyone you assign here can open the Gift Counter for this campaign at{" "}
                <span className="font-mono text-[11px] text-ink-700">/staff</span>, where they scan the winner's
                QR code — or type the short code — to mark the prize collected. Each code works exactly once.
              </p>
            </div>
          </div>
          <div className="mt-4">
            <StaffAssignmentPanel campaignId={campaignId} />
          </div>
        </div>
      )}

      {wheelImageUrl && segments.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-ink-600">
            Live check — slice 1 should sit where your first reward row is drawn, slice 2 where your second is,
            and so on. If a number lands on the wrong prize, use the ↑↓ arrows above to fix the order.
          </p>
          <div className="relative mx-auto aspect-square w-[200px]">
            <div className="absolute inset-0 overflow-hidden rounded-full border-2 border-mist-300 shadow-soft">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={wheelImageUrl} alt="Wheel preview" className="h-full w-full object-cover" />
            </div>
            {/* Reference marker — the same fixed top position the public spin page's pointer sits at. */}
            <div className="absolute left-1/2 top-0 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-ink-900 bg-white shadow-soft" />
            {segments.map((_, i) => {
              const sliceAngle = 360 / segments.length;
              const center = i * sliceAngle + sliceAngle / 2;
              return (
                <div
                  key={i}
                  className="absolute left-1/2 top-1/2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold text-white shadow-soft"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${center}deg) translateY(-72px) rotate(${-center}deg)`,
                  }}
                >
                  {i + 1}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="flex justify-end border-t border-mist-200 pt-5">
        <Button type="button" onClick={handleSave} loading={saving} variant={saved ? "secondary" : "primary"}>
          {saved ? (
            <>
              <Check className="h-4 w-4" /> Saved
            </>
          ) : (
            <>
              <Save className="h-4 w-4" /> Save Wheel Setup
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
