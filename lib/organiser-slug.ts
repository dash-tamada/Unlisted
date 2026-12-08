/** Turns a free-text organizerName ("Tamada Media") into the short,
 *  clean URL segment used by app/[organiserSlug]/page.tsx ("tamadamedia") —
 *  lowercased, with every character that isn't a-z/0-9 simply dropped
 *  (no dashes/underscores substituted — the request was specifically a
 *  gapless, punctuation-free slug, not the usual "tamada-media" pattern).
 *
 *  There's no separate Organiser table/slug column on Campaign — organizerName
 *  stays the one free-text field it always was — so this is computed fresh
 *  wherever a link is built (components/public/EventPageContent.tsx) and
 *  again when resolving that slug back to a real organizerName
 *  (lib/event-details.ts#getOrganiserPageData). Two differently-typed
 *  organizer names that happen to slugify to the same string ("Tamada
 *  Media" and "TamadaMedia") would collide onto the same profile page —
 *  an accepted trade-off for not needing a schema migration, and no
 *  different in kind from the exact-string-match limitation the
 *  eventCount/hostingSince aggregation already has (see OrganiserStats'
 *  own comment in lib/event-details.ts). */
export function slugifyOrganiserName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}
