import Link from "next/link";
import { ChevronLeft, Calendar, Users } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { Footer } from "@/components/public/Footer";
import { EventRow } from "@/components/public/EventRow";
import { formatDateIST } from "@/lib/ist-time";
import { getOrganiserPageData } from "@/lib/event-details";

// Public organiser profile, at the site ROOT (getout.live/tamadamedia) —
// deliberately not nested under /organiser, per what this was asked to be.
// That means this dynamic segment lives at the same level as every other
// top-level route (app/about, app/events, app/campaign, ...): Next.js
// always resolves an exact static folder name before falling back to a
// `[dynamic]` one at the same level, so those existing routes are safe —
// but it also means an organiser whose slugified name COLLIDES with one of
// those reserved words (e.g. an organiser slugifying to "events" or
// "about") can never be reached at the root; the static route always wins.
// lib/organiser-slug.ts's slug is just the organiser name with everything
// but a-z/0-9 stripped, so there's no way to reserve/escape around this at
// the slug layer — it would need a rename of the colliding top-level route
// instead, if that ever actually happens.
//
// This used to live at /organiser/[name] — that route now just redirects
// here (see app/organiser/[name]/page.tsx) so any link already shared with
// the old path keeps working instead of 404ing.
export const dynamic = "force-dynamic";

export default async function OrganiserPage({ params }: { params: { organiserSlug: string } }) {
  // The slug EventPageContent.tsx builds with lib/organiser-slug.ts is
  // already lowercase — lowercased again here too so a manually-typed or
  // shared link with different casing still resolves instead of 404ing.
  const slug = params.organiserSlug.toLowerCase();
  const data = await getOrganiserPageData(slug);

  if (!data) {
    return (
      <div className="min-h-dvh bg-background font-sans text-on-background antialiased">
        <StorefrontHeader />
        <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
          <p className="font-ui text-body-md text-on-surface-variant">We couldn&apos;t find this organiser.</p>
        </div>
        <Footer />
      </div>
    );
  }

  const { organiser, bannerUrl, tagline, live, upcoming, past } = data;
  // Live and Upcoming render as one combined section, matching /events —
  // no separate "Live" row, with anything happening right now listed first.
  const upcomingCombined = [...live, ...upcoming];

  return (
    <div className="min-h-dvh bg-background font-sans text-on-background antialiased">
      <StorefrontHeader />

      <div className="mx-auto w-full max-w-5xl px-4 pt-5 sm:px-6">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 font-ui text-label-md text-on-surface-variant transition-colors duration-quick hover:text-on-surface"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Back to events
        </Link>
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-6">
        {/* Banner card — the organiser's own most-recently-published event
            image as the backdrop (see getOrganiserPageData's comment: there
            is no dedicated organiser image field, this reuses whatever
            banner/spotlight art they've already uploaded for an event), with
            a dark-to-transparent scrim so the name/stats stay legible over
            any photo. Falls back to the same brand gradient EventCard/
            EventDetailsContent already use for a missing image when this
            organiser has never set one on any event — "a temp image for
            all", consistently themed rather than a literal stock photo. */}
        <div className="relative flex min-h-[9rem] items-center overflow-hidden rounded-card border border-outline-variant p-5 sm:p-6">
          {bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary-container to-[#2a0c16]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/15" />

          <div className="relative flex min-w-0 flex-1 items-center gap-4">
            {/* Initial rather than a stock avatar illustration — same
                reasoning as the compact "Organised by" card this page was
                reached from. White background so it reads against any
                banner photo, not just the fallback gradient. */}
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white font-editorial text-lg font-bold text-on-surface sm:h-16 sm:w-16 sm:text-xl">
              {organiser.name.trim().charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate font-editorial text-xl font-bold text-white sm:text-2xl">{organiser.name}</p>
              {tagline && <p className="mt-0.5 truncate font-ui text-sm text-white/75">{tagline}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-ui text-xs text-white/85">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  {organiser.eventCount} {organiser.eventCount === 1 ? "event" : "events"}
                </span>
                {organiser.hostingSince && (
                  <span className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    Hosting since <span className="font-semibold text-white">{formatDateIST(organiser.hostingSince)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* EventRow itself renders nothing when its list is empty, so an
          organiser with only past events (or only upcoming ones) never
          shows a stray empty "Upcoming Events"/"Past Events" heading. */}
      <EventRow title="Upcoming Events" events={upcomingCombined} variant="upcoming" forceGrid />
      <EventRow title="Past Events" events={past} variant="past" forceGrid />

      <Footer />
    </div>
  );
}
