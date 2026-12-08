// Shared between the homepage's "Browse by Vibe" tiles
// (components/public/BrowseByVibe.tsx) and the admin's Event Details form
// (components/campaign-wizard/EventDetailsFields.tsx) — keeping this in one
// place means the dropdown an admin picks from can never drift out of sync
// with what the storefront tiles actually filter by (a campaign's
// `category` field is matched case-insensitively against these labels).
export const VIBE_LABELS = ["Jamming", "Sports", "Family", "Space"] as const;

export type VibeLabel = (typeof VIBE_LABELS)[number];

// Jamming and Space are Unsplash photographs, free under the Unsplash
// Licence — Jamming by Saubhagya gandharv, Space by Tanmay Abhay Mahajan.
// Sports and Family are artwork supplied by the original platform and served from
// public/vibes, so those two are the only tiles that keep working with no
// network access to a third-party CDN. Worth remembering if the hotlinked
// pair ever start failing: the fix is to put local copies beside these.
//
// Shared between BrowseByVibe (homepage tiles) and the /vibe/[category]
// cover page (its hero photo + the "other categories" peek stack) so the
// same picture always represents the same vibe everywhere on the site.
//
// The type stays `string | null` even though all four now have a picture.
// Null is what a newly added category looks like before anyone has chosen
// artwork for it, and every surface that reads this already falls back to
// the category's icon-and-accent treatment — a finished-looking tile rather
// than an empty frame. Narrowing the type would delete that safety net for
// the next category someone adds.
export const VIBE_IMAGES: Record<VibeLabel, string | null> = {
  Jamming: "https://images.unsplash.com/photo-1646765444015-5881f0fab3e8?fm=jpg&q=80&w=900&auto=format&fit=crop",
  Sports: "/vibes/sports.jpg",
  Family: "/vibes/family.jpg",
  Space: "https://images.unsplash.com/photo-1761719067175-844586e41827?fm=jpg&q=80&w=900&auto=format&fit=crop",
};




/** One accent per category, as an RGB triplet so it can be used at any
 *  alpha. Sampled from the supplied 3D artwork below rather than chosen
 *  independently, so a tile's glow and its icon are the same colour instead
 *  of two colours that nearly match — which reads worse than either. Used
 *  wherever a category needs a colour and has no photograph: the cover page
 *  hero, the "other categories" peek stack, the empty-artwork tile. */
export const VIBE_ACCENTS: Record<VibeLabel, string> = {
  Jamming: "254 157 26",
  Sports: "54 185 168",
  Family: "204 29 89",
  Space: "104 118 214",
};

/** The supplied 3D artwork, one per category, cropped from the design and
 *  served locally. Each file already carries its own card background and
 *  glow, which is why the tile that uses it paints no gradient of its own —
 *  a CSS glow underneath would fight the one baked into the picture. */
export const VIBE_ICONS: Record<VibeLabel, string> = {
  Jamming: "/vibes/icons/jamming.png",
  Sports: "/vibes/icons/sports.png",
  Family: "/vibes/icons/family.png",
  Space: "/vibes/icons/space.png",
};
