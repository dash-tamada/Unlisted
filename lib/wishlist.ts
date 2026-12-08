// Shared client-only wishlist storage — a plain Set<string> of campaign ids
// kept in localStorage, no account needed. Used by EventCard (the heart
// toggle on each card) and StorefrontHeader (the count badge in the nav),
// kept in sync between them via a "unlistedd:wishlist" window event since
// localStorage writes don't trigger a "storage" event in the same tab.
const WISHLIST_KEY = "unlistedd_wishlist";
export const WISHLIST_EVENT = "unlistedd:wishlist";

export function readWishlist(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(WISHLIST_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeWishlist(ids: Set<string>) {
  window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(Array.from(ids)));
  window.dispatchEvent(new Event(WISHLIST_EVENT));
}

/** Toggles a campaign id in the wishlist and returns the new membership
 *  state (true = now wishlisted). */
export function toggleWishlist(id: string): boolean {
  const ids = readWishlist();
  const next = !ids.has(id);
  if (next) ids.add(id);
  else ids.delete(id);
  writeWishlist(ids);
  return next;
}
