import { formatInTimeZone } from "date-fns-tz";

const IST_TIME_ZONE = "Asia/Kolkata";

/**
 * date-fns `format` tokens, but always evaluated in IST — a drop-in
 * replacement for `format(new Date(x), pattern)` in CLIENT components.
 *
 * Plain date-fns `format` reads a Date's local getters, so it renders in the
 * host timezone: on the server (Vercel = UTC) an event card shows one day/
 * time, and in the browser (IST) it shows another. On a Client Component that
 * text is produced BOTH during SSR and during hydration, so the two disagree
 * and React throws a hydration error (#418/#423/#425) — which makes it
 * discard the server HTML and re-render the entire page on the client, a real
 * perceived-performance hit. `formatInTimeZone` pins the zone using date-fns'
 * own (ICU-independent) formatting, so server and client produce identical
 * text and hydration holds.
 */
export function formatEventDateIST(date: Date | string, pattern: string): string {
  return formatInTimeZone(new Date(date), IST_TIME_ZONE, pattern);
}

/**
 * Formats a date/time the way a visitor should see it — always in India
 * Standard Time, regardless of what timezone the server process itself
 * happens to be running in.
 *
 * Why this exists: `date-fns`'s `format()` reads a Date's *local* getters
 * (getHours, getDate, ...), which resolve against whatever timezone the
 * host process is set to. Vercel's Node runtime defaults to UTC, so an
 * event saved for 10:30 PM IST (a real, fixed instant) was rendering as
 * "5:00 PM" on any Server Component that formatted it directly with
 * date-fns — a straight 5.5-hour offset. Client Components didn't show
 * this (the visitor's own browser is already in IST), which is why only
 * the server-rendered event details page's time badge was wrong.
 *
 * `Intl.DateTimeFormat` with an explicit `timeZone` sidesteps the host
 * timezone entirely, so this is correct both on Vercel (UTC) and on a
 * dev machine already set to IST.
 */
function formatIST(date: Date | string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST_TIME_ZONE, ...options }).format(new Date(date));
}

/** e.g. "3 Aug" — matches date-fns' "d MMM" pattern used across the storefront. */
export function formatDateIST(date: Date | string): string {
  return formatIST(date, { day: "numeric", month: "short" });
}

/** e.g. "10:30 PM" — matches date-fns' "h:mm a" pattern (uppercase AM/PM). */
export function formatTimeIST(date: Date | string): string {
  return formatIST(date, { hour: "numeric", minute: "2-digit", hour12: true }).replace(/am|pm/i, (m) =>
    m.toUpperCase()
  );
}

/**
 * e.g. "27 August 2026" — full month name + year (date-fns "d MMMM yyyy"),
 * for contexts that need an unambiguous, self-contained date with no
 * separate year shown elsewhere — e.g. the WhatsApp ticket confirmation
 * template's Date & Time variable, which is the single line of text a
 * customer sees for when their event is. Same server-timezone bug as
 * formatDateIST/formatTimeIST above (this is the fix for the "event is
 * 8:00 PM but the WhatsApp message showed 2:30 PM" report — that message
 * is composed server-side in lib/tickets.ts, so it needs the same
 * IST-explicit formatting client-rendered pages get for free from the
 * visitor's own browser).
 */
export function formatLongDateIST(date: Date | string): string {
  return formatIST(date, { day: "numeric", month: "long", year: "numeric" });
}

/**
 * Parses the value of an HTML `<input type="datetime-local">` (e.g.
 * "2026-08-03T01:30", no timezone) as India Standard Time wall-clock,
 * returning the correct UTC instant — regardless of what timezone the
 * server process handling the request happens to be running in.
 *
 * Why this exists: `new Date("2026-08-03T01:30")` interprets that string
 * using whatever timezone the *executing process* is set to, per the JS
 * spec. That's fine when the admin's browser AND the server saving the
 * value are both IST (e.g. local dev), but this app also runs on Vercel,
 * whose Node runtime defaults to UTC — there, the exact same input would
 * silently get stored as 01:30 UTC (which is 6:30 AM IST, not the 1:30 AM
 * IST the admin actually typed), a real, ~5.5-hour, environment-dependent
 * bug. Parsing the pieces manually and computing the UTC instant against a
 * fixed +05:30 offset makes saving a date correct no matter where this
 * code runs — the same category of fix as formatDateIST/formatTimeIST
 * above, just for the write path instead of the read path.
 */
export function parseISTDateTimeLocal(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return new Date(value);
  const [, year, month, day, hour, minute] = match;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const utcMs =
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) - IST_OFFSET_MS;
  return new Date(utcMs);
}
