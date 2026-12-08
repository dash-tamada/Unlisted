/**
 * Premium Pass — shared types + normalizers for the designed post-booking
 * ticket (see components/public/EventPass.tsx). One place defines the shape
 * of the admin-configured pass so the PATCH route, the two public APIs
 * (orders + event-registrations), the admin designer, and the renderer all
 * agree on it.
 *
 * Everything here is presentation-only: a pass carries no entitlement, it
 * just re-skins the QR/code the door already trusts. That's why the config
 * is safe to accept from the campaign PATCH and echo back on public routes.
 */

/** A single sponsor cell in the pass footer grid. `tier` is a free-text
 *  label the admin groups by ("Title Sponsor", "Gold Sponsor"); `logoUrl`
 *  is a Vercel Blob URL uploaded under the campaign's own media prefix. */
export type PassSponsor = {
  tier: string;
  name: string;
  logoUrl: string;
};

/** The admin-configured half of a pass — stored on the Campaign row and
 *  echoed to the public ticket pages. Attendee-specific values (name, QR,
 *  code) are NOT here; those come from the registration/order at render
 *  time (see PassHolder in the component). */
export type PassConfig = {
  enabled: boolean;
  theme: string | null;
  logoUrl: string | null;
  tagline: string | null;
  validityLabel: string | null;
  footerNote: string | null;
  categoryTags: string[];
  accessItems: string[];
  sponsors: PassSponsor[];
};

/** Default deep-plum gradient base, matching the reference visitor pass, used
 *  when the admin hasn't picked a theme colour. */
export const PASS_DEFAULT_THEME = "#43213A";

/** Shown when the admin leaves the footer note blank. */
export const PASS_DEFAULT_FOOTER_NOTE =
  "Please show this digital pass at the entrance counters. Admits one — non-transferable.";

/** Coerces whatever is stored in Campaign.passSponsors (Prisma Json) into a
 *  clean PassSponsor[], dropping anything malformed so a bad payload can't
 *  break the renderer. A sponsor with no logo AND no name is meaningless, so
 *  it's dropped; a logo-only or name-only entry is kept (the grid renders a
 *  text chip when there's no logo). */
export function normalizePassSponsors(raw: unknown): PassSponsor[] {
  if (!Array.isArray(raw)) return [];
  const out: PassSponsor[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const tier = typeof rec.tier === "string" ? rec.tier.trim().slice(0, 60) : "";
    const name = typeof rec.name === "string" ? rec.name.trim().slice(0, 80) : "";
    const logoUrl = typeof rec.logoUrl === "string" ? rec.logoUrl.trim() : "";
    if (!name && !logoUrl) continue;
    out.push({ tier, name, logoUrl });
  }
  return out.slice(0, 40);
}

/** Coerces a stored/submitted list of chips or bullets into a trimmed,
 *  de-duplicated, length-capped string[]. */
export function normalizePassStringList(raw: unknown, maxItems = 24, maxLen = 120): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string") continue;
    const t = v.trim().slice(0, maxLen);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** The Campaign columns this reads — a structural subset so any object with
 *  these fields (a full Prisma Campaign, or a partial select) can be passed. */
export type CampaignPassFields = {
  passEnabled?: boolean | null;
  passTheme?: string | null;
  passLogoUrl?: string | null;
  passTagline?: string | null;
  passValidityLabel?: string | null;
  passFooterNote?: string | null;
  passCategoryTags?: string[] | null;
  passAccessItems?: string[] | null;
  passSponsors?: unknown;
};

/** Reads the pass configuration off a Campaign row into the clean PassConfig
 *  the public APIs echo and the renderer consumes. */
export function resolvePassConfig(campaign: CampaignPassFields): PassConfig {
  return {
    enabled: campaign.passEnabled === true,
    theme: campaign.passTheme?.trim() || null,
    logoUrl: campaign.passLogoUrl?.trim() || null,
    tagline: campaign.passTagline?.trim() || null,
    validityLabel: campaign.passValidityLabel?.trim() || null,
    footerNote: campaign.passFooterNote?.trim() || null,
    categoryTags: normalizePassStringList(campaign.passCategoryTags ?? []),
    accessItems: normalizePassStringList(campaign.passAccessItems ?? []),
    sponsors: normalizePassSponsors(campaign.passSponsors ?? []),
  };
}
