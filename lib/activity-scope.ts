/** Standalone On Ground Activities live in the Campaign table (see the
 *  `standaloneActivity` comment in prisma/schema.prisma for why), which
 *  means every query that means "events" has to say so explicitly. Spread
 *  this into the `where` of any campaign query that feeds an event-facing
 *  surface — the admin Events list, dashboard event counts, the public
 *  storefront — so a standalone activity never leaks in as an event.
 *
 *  The On Ground Activities screens deliberately do NOT use this: that is
 *  the one place both kinds are meant to appear together. */
// `deletedAt: null` is folded in here so every event-facing listing/count that
// already uses this scope also excludes soft-deleted rows (see
// Campaign.deletedAt) — without touching each call site. Master Data reads
// through participant.campaign, not this scope, so deleted rows still show there.
export const EVENTS_ONLY: { standaloneActivity: boolean; deletedAt: null } = {
  standaloneActivity: false,
  deletedAt: null,
};

/** The inverse view, used by the On Ground Activities list: an event that
 *  was added to activities (any category), or a standalone activity. A
 *  plain event is not listed until someone adds it. */
export const ACTIVITIES_ONLY: {
  deletedAt: null;
  OR: ({ activityEnabled: boolean } | { standaloneActivity: boolean })[];
} = {
  // Soft-deleted competitions/activities drop out of the On Ground list too,
  // while their collected data survives in Master Data.
  deletedAt: null,
  OR: [{ activityEnabled: true }, { standaloneActivity: true }],
};
