/** The catalog of On Ground Activity types.
 *
 *  THIS IS THE ONE PLACE A NEW ACTIVITY TYPE GETS ADDED. Append an entry
 *  here and it appears as a tab on /admin/on-ground-activities, becomes a
 *  choice in the "New Activity" dialog, and is accepted by the activities
 *  API — no other file needs a new branch except the detail page, which
 *  maps a category to the panel that configures it.
 *
 *  Stored on Campaign.activityCategory as a plain string (see the schema
 *  comment). "COMPETITION" is the default, so every activity that predates
 *  this concept is already in the right place. */
/** How a category behaves on the On Ground Activities page.
 *  "LIST"      — a list of activities you add events to / create standalone
 *                ones in; each row opens its own setup.
 *  "FORMS"     — a list of registration forms: empty until one is built,
 *                with a "Custom" button that opens the form builder.
 *  "DRAWS"     — a list of lucky draws, each run over one form's responses. */
export type ActivityCategoryMode = "LIST" | "FORMS" | "DRAWS";

export const ACTIVITY_CATEGORIES = [
  {
    key: "COMPETITION",
    label: "Competition",
    mode: "LIST" as ActivityCategoryMode,
    /** Shown under the tab when the category has nothing in it yet. */
    blurb: "Quiz and Spin the Wheel experiences participants play at the venue.",
    /** Says where the setup for this category actually lives — the empty
     *  state is the only place someone learns that, so it is spelled out
     *  rather than left to be discovered by clicking. */
    setupHint: "Add one or create a standalone activity to open its Quiz / Spin the Wheel setup.",
  },
  {
    key: "REGISTRATION",
    label: "Registrations",
    mode: "FORMS" as ActivityCategoryMode,
    blurb: "A custom sign-up form participants fill in at the venue — your own fields, your own questions.",
    setupHint: "",
  },
  {
    key: "LUCKY_DRAW",
    label: "Lucky Draw",
    mode: "DRAWS" as ActivityCategoryMode,
    blurb: "Pick winners at random from the people who filled in a registration form, live on a shareable page.",
    setupHint: "",
  },
] as const;

export type ActivityCategoryKey = (typeof ACTIVITY_CATEGORIES)[number]["key"];

export const DEFAULT_ACTIVITY_CATEGORY: ActivityCategoryKey = "COMPETITION";

export function isActivityCategory(value: unknown): value is ActivityCategoryKey {
  return typeof value === "string" && ACTIVITY_CATEGORIES.some((c) => c.key === value);
}

export function activityCategoryLabel(value: string): string {
  return ACTIVITY_CATEGORIES.find((c) => c.key === value)?.label ?? value;
}
