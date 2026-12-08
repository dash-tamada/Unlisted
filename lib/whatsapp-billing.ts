import { prisma } from "./prisma";
import { computePricing } from "./gst";

/**
 * Server-side accessor for WhatsApp messaging cost-tracking settings — same
 * "singleton" SiteSettings row the GST identity, social links, and
 * refund-fee config already live on (see lib/refund-settings.ts's own
 * comment for why that's not a new storage concept), plus the per-organizer
 * rate override on Organization.
 *
 * Despite the "CustomMessage" naming below (kept from when this only served
 * the Custom Message feature), the rate lookup is generic by category, not
 * by feature — getCustomMessageRatePaise(orgId, "UTILITY") is exactly what
 * the Feedback Form invite send also calls (see
 * app/api/campaigns/[id]/feedback-form/send/route.ts). Renaming it was more
 * churn than value; the doc comments here are what to trust over the name.
 *
 * Why the Custom Message side of this exists at all: the Custom Message
 * template (lib/pinnacle-whatsapp.ts#sendPinnacleCustomMessage) is ONE
 * shared Pinnacle/Meta template for every organiser on the platform. Meta
 * can (and, this engagement, did — three times) approve that template
 * under a different category than what was actually submitted, based on
 * its own automated content review. There is no reliable way for this app
 * to ask Meta/Pinnacle "what category is this template right now" at send
 * time, so SiteSettings.customMessageCategory is a plain fact a Super Admin
 * sets after checking Pinnacle's own template dashboard — not something
 * computed here. Every send is tagged with whatever this says AT THAT
 * MOMENT (EventCustomMessage.category), so correcting this later never
 * rewrites the cost/category already recorded on past sends. The Feedback
 * Form invite template (`event_feedback_invite`) has never had this
 * reclassification problem — it's hardcoded as "UTILITY" at its one call
 * site rather than read from a settings field, since there's nothing to
 * reclassify.
 */

/** GST on the Pinnacle/Meta messaging service itself (an input cost to this
 *  platform, unrelated to the ticket-sale GST fields on Campaign/Order —
 *  those tax what a buyer pays for a ticket; this taxes what Tamada Media
 *  pays Pinnacle for sending a message). Standard 18% GST-on-services rate,
 *  split evenly CGST/SGST for an intra-state supply, same convention as
 *  lib/gst.ts. Fixed here rather than a Settings field because it was given
 *  as a rate fact ("18% GST"), not a business choice to be revisited — ask
 *  if this should move into Settings instead. */
const WHATSAPP_GST_CGST_BP = 900;
const WHATSAPP_GST_SGST_BP = 900;

export type CustomMessageCategory = "UTILITY" | "MARKETING";

const SINGLETON_ID = "singleton";

/** Which category the shared Custom Message template is currently approved
 *  under, per whatever a Super Admin last confirmed in Pinnacle's own
 *  dashboard. Defaults to "MARKETING" (not "UTILITY") if the settings row
 *  doesn't exist yet — the safer default, since treating a Marketing-only
 *  approval as Utility would understate cost and risk category-mismatch
 *  policy issues, whereas the reverse only overstates cost. */
export async function getCustomMessageCategory(): Promise<CustomMessageCategory> {
  const settings = await prisma.siteSettings.findUnique({
    where: { id: SINGLETON_ID },
    select: { customMessageCategory: true },
  });
  return settings?.customMessageCategory === "UTILITY" ? "UTILITY" : "MARKETING";
}

/** The per-message rate (in paise) that applies to `organizationId`'s
 *  Custom Message sends for `category` right now — the organization's own
 *  override if a Super Admin has set one, otherwise the platform default.
 *  `organizationId: null` (a platform-owned event, no Organization row at
 *  all) always uses the platform default, since there's no per-organizer
 *  override to check. Returns 0 (not billed) if nothing has been
 *  configured anywhere — this deliberately does NOT throw, since an
 *  unconfigured rate shouldn't block sending the message itself, only
 *  leave its cost at zero until a Super Admin sets a real rate. */
export async function getCustomMessageRatePaise(
  organizationId: string | null,
  category: CustomMessageCategory
): Promise<number> {
  const settings = await prisma.siteSettings.findUnique({
    where: { id: SINGLETON_ID },
    select: { defaultWhatsappUtilityRatePaise: true, defaultWhatsappMarketingRatePaise: true },
  });
  const defaultRate =
    category === "UTILITY"
      ? settings?.defaultWhatsappUtilityRatePaise ?? 0
      : settings?.defaultWhatsappMarketingRatePaise ?? 0;

  if (!organizationId) return defaultRate;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { whatsappUtilityRatePaise: true, whatsappMarketingRatePaise: true },
  });
  if (!org) return defaultRate;

  const override = category === "UTILITY" ? org.whatsappUtilityRatePaise : org.whatsappMarketingRatePaise;
  return override ?? defaultRate;
}

/** Pure — the GST-inclusive total cost for `recipientCount` messages at
 *  `ratePaise` each. `ratePaise` is the pre-tax rate (what's typed into
 *  Settings, e.g. ₹1.00 for Marketing or ₹0.20 for Utility); GST is added
 *  on top of the recipientCount*ratePaise line total, not per message, so
 *  rounding only happens once per send rather than drifting across
 *  hundreds of individual messages. Reuses lib/gst.ts#computePricing
 *  (exclusive mode, no discount) rather than reimplementing the same
 *  half-up rounding and CGST/SGST split rules a second time. */
function computeMessagingCostPaise(recipientCount: number, ratePaise: number): number {
  if (recipientCount <= 0 || ratePaise <= 0) return 0;
  const { totalPaise } = computePricing({
    gstEnabled: true,
    cgstRateBp: WHATSAPP_GST_CGST_BP,
    sgstRateBp: WHATSAPP_GST_SGST_BP,
    priceIncludesGst: false,
    grossListedPaise: recipientCount * ratePaise,
  });
  return totalPaise;
}

/** Total cost (GST-inclusive) for a Custom Message send with
 *  `recipientCount` successful (not failed) recipients, at `ratePaise` per
 *  message (Marketing or Utility, whichever getCustomMessageCategory()
 *  says is currently live). */
export function computeCustomMessageCostPaise(recipientCount: number, ratePaise: number): number {
  return computeMessagingCostPaise(recipientCount, ratePaise);
}

/** Total cost (GST-inclusive) for a Feedback Form invite send —
 *  identical arithmetic to computeCustomMessageCostPaise, kept as its own
 *  named function since it's always billed as Utility and callers
 *  shouldn't have to know the two happen to share an implementation. */
export function computeFeedbackInviteCostPaise(recipientCount: number, ratePaise: number): number {
  return computeMessagingCostPaise(recipientCount, ratePaise);
}

/** The per-message rate (in paise) for the Campaign (WhatsApp broadcast)
 *  feature — same override shape as getCustomMessageRatePaise (an
 *  organization's own Organization.whatsappBroadcastRatePaise if a Super
 *  Admin set one, else the platform default
 *  SiteSettings.defaultWhatsappBroadcastRatePaise, which itself defaults to
 *  100 paise / ₹1.00 — the agreed live rate — rather than 0). `organizationId:
 *  null` (a Super-Admin-run broadcast) always uses the platform default.
 *
 *  Deliberately flat, with no Utility/Marketing split the way Custom
 *  Message's rate has (getCustomMessageRatePaise / SiteSettings.
 *  customMessageCategory) — this was written before `event_campaign_broadcast`
 *  had a Pinnacle/Meta category decision. It's now confirmed approved as
 *  Marketing (Template ID 3749670, approved 08-09-2026), same as Custom
 *  Message ended up. If category-aware billing is wanted here too, mirror
 *  that feature's pattern: add a `campaignBroadcastCategory` field to
 *  SiteSettings and branch the rate on it — not yet built, since the
 *  original spec for this feature was a flat ₹1/message + 18% GST
 *  regardless of category. */
export async function getBroadcastRatePaise(organizationId: string | null): Promise<number> {
  const settings = await prisma.siteSettings.findUnique({
    where: { id: SINGLETON_ID },
    select: { defaultWhatsappBroadcastRatePaise: true },
  });
  const defaultRate = settings?.defaultWhatsappBroadcastRatePaise ?? 100;

  if (!organizationId) return defaultRate;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { whatsappBroadcastRatePaise: true },
  });
  return org?.whatsappBroadcastRatePaise ?? defaultRate;
}

/** Total cost (GST-inclusive) for a Campaign broadcast send — same
 *  arithmetic as computeCustomMessageCostPaise/computeFeedbackInviteCostPaise,
 *  kept as its own named function for the same reason those two are. */
export function computeBroadcastCostPaise(recipientCount: number, ratePaise: number): number {
  return computeMessagingCostPaise(recipientCount, ratePaise);
}
