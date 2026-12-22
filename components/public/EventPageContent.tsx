import Link from "next/link";
import {
  CalendarClock,
  Hourglass,
  Users,
  Languages,
  Music2,
  MapPin,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Camera,
  FileText,
  Ticket,
} from "lucide-react";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";
import { ShareButton } from "@/components/public/ShareButton";
import { EventWishlistButton } from "@/components/public/EventWishlistButton";
import { InterestButton } from "@/components/public/InterestButton";
import { EventPhotoGallery } from "@/components/public/EventPhotoGallery";
import { EventStickyBar } from "@/components/public/EventStickyBar";
import { EventAbout } from "@/components/public/EventAbout";
import { EventMediaStrip } from "@/components/public/EventMediaStrip";
import { AnalyticsPageViewTracker } from "@/components/public/AnalyticsPageViewTracker";
import { PartnerPixelTracker } from "@/components/public/PartnerPixelTracker";
import { slugifyOrganiserName } from "@/lib/organiser-slug";
import type { EventDetailsData } from "@/lib/event-details";
import { eventPhotoAccessWindow } from "@/lib/fotoowl-shared";

/**
 * The full-page event view: title band, media strip, then a two-column body
 * with the booking card pinned in the right rail.
 *
 * Separate from EventDetailsContent, which stays as the compact card for the
 * intercepted @modal route. A popup over the homepage and a destination page
 * want genuinely different shapes; the cost is that the two can drift, so
 * treat the modal as the summary and this as the whole record.
 */

type FaqItem = { question: string; answer: string };

function Fact({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 font-ui text-body-sm text-on-surface-variant">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-on-surface-variant/70" />
      <span>{children}</span>
    </li>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="eyebrow flex items-center gap-3 text-primary">
      <span aria-hidden className="h-px w-6 bg-primary/70" />
      {children}
    </h2>
  );
}

/** A tappable row in the right rail — venue, start time. */
function RailRow({
  icon: Icon,
  title,
  subtitle,
  href,
}: {
  icon: React.ElementType;
  title: string;
  subtitle?: string | null;
  href?: string | null;
}) {
  const inner = (
    <>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-ui text-body-md font-semibold leading-snug text-on-surface">{title}</p>
        {subtitle && <p className="mt-0.5 font-ui text-body-sm text-on-surface-variant">{subtitle}</p>}
      </div>
      {href && <ChevronRight className="h-4 w-4 shrink-0 text-on-surface-variant" />}
    </>
  );

  const className =
    "flex items-start gap-3 p-4 transition-colors duration-quick" + (href ? " hover:bg-surface-container-low" : "");

  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {inner}
    </a>
  ) : (
    <div className={className}>{inner}</div>
  );
}

export function EventPageContent({
  campaign,
  isPast,
  interestCount,
  existingInterest,
  eventPhotos,
  startingTicketPrice,
  organiser,
  partnerPixelId,
  hasBookableTicketing,
}: EventDetailsData) {
  const tags = Array.isArray(campaign.tags) ? (campaign.tags as string[]) : [];
  const rules = Array.isArray(campaign.rules) ? (campaign.rules as string[]) : [];
  const faq = Array.isArray(campaign.faq) ? (campaign.faq as unknown as FaqItem[]) : [];
  const poster = campaign.eventDetailBannerUrl || campaign.eventBannerUrl || campaign.spotlightImageUrl;
  const about = campaign.eventDescription || campaign.description;

  const mapQuery = [campaign.venue, campaign.propertyLocationAddress, campaign.city].filter(Boolean).join(", ");
  const mapUrl = mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : null;

  const resolvedPrice = campaign.priceAmount ?? startingTicketPrice;
  const priceLabel = campaign.isPaid
    ? resolvedPrice != null
      ? `₹${resolvedPrice.toLocaleString("en-IN")}`
      : "See tickets"
    : "Free";

  // Fixed IST, not the server's timezone — Vercel's Node runtime defaults to
  // UTC, which previously badged a 10:30 PM event as 5:00 PM. This is a
  // Server Component, so nothing corrects it in the browser afterwards.
  const dateLabel = campaign.startDate ? formatDateIST(campaign.startDate) : null;
  const timeLabel = campaign.startDate ? formatTimeIST(campaign.startDate) : null;

  // BUGFIX 2026-09-15: this used to be `!isPast && campaign.eventRegistrationEnabled`
  // — eventRegistrationEnabled defaults to false, has no admin UI to turn
  // on, and per its own schema comment gates the separate free-RSVP
  // "Event Registration" add-on, not native paid ticketing. That made a
  // correctly-configured, ACTIVE ticket type still show "Opening soon"
  // here forever. hasBookableTicketing (lib/ticket-phases.ts) is the real,
  // live signal — the same one the /tickets endpoint and checkout use —
  // so either it or the legacy flag opens booking.
  const bookingOpen = !isPast && (hasBookableTicketing || campaign.eventRegistrationEnabled);
  const ctaLabel = bookingOpen ? (campaign.isPaid ? "Book tickets" : "Register") : null;
  const disabledLabel = isPast ? "Event ended" : "Opening soon";

  const hasFacts =
    campaign.language || campaign.durationLabel || campaign.ageGroup || campaign.genre || campaign.bestSuitedFor;

  return (
    <>
      <AnalyticsPageViewTracker campaignId={campaign.id} />
      {partnerPixelId && <PartnerPixelTracker pixelId={partnerPixelId} />}

      {/* Poster first on a phone, title first from md up. On a small screen
          the artwork IS the headline — it is what someone recognises before
          they read anything — and pushing it below a wrapped three-line
          title means the thing that sells the event starts below the fold.
          On desktop the title has room to sit above without costing the
          poster its place, and reading order there starts with words.
          Implemented as flex order on one wrapper so the DOM order stays
          title-then-poster for screen readers and search engines. */}
      <div className="flex flex-col">
        <div className="order-2 mx-auto w-full max-w-6xl px-4 pb-6 pt-6 sm:px-6 md:order-1 md:pt-8">
          {(dateLabel || timeLabel) && (
            <p className="eyebrow flex items-center gap-3 text-primary">
              <span aria-hidden className="h-px w-8 bg-primary/70" />
              {dateLabel}
              {dateLabel && timeLabel ? ` · ${timeLabel}` : timeLabel}
              {campaign.category ? <span className="text-on-surface-variant/60"> · {campaign.category}</span> : null}
            </p>
          )}
          <h1
            className="page-title mt-4 font-display font-bold uppercase leading-[0.95] tracking-[0.01em] text-on-surface"
            style={{ fontSize: "clamp(2.75rem, 7.5vw, 6.5rem)" }}
          >
            <span>{campaign.name}</span>
          </h1>
          {campaign.subtitle && (
            <p className="page-rise mt-3 max-w-2xl font-statement text-lg font-light text-on-surface/75 sm:text-xl">
              {campaign.subtitle}
            </p>
          )}
        </div>

        <div className="order-1 md:order-2">
          <EventMediaStrip name={campaign.name} poster={poster} photos={isPast ? [] : eventPhotos} />
        </div>
      </div>

      {/* ------------------------------------------------- BODY */}
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-28 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-10">
          <section data-reveal="rise">
            <Heading>About</Heading>
            <div className="mt-3">
              {about ? (
                <EventAbout text={about} />
              ) : (
                <p className="font-ui text-body-md text-on-surface-variant">
                  No description added for this event yet.
                </p>
              )}
            </div>
          </section>

          {hasFacts && (
            <section data-reveal="rise">
              <Heading>Things to know</Heading>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {campaign.language && <Fact icon={Languages}>Event will be in {campaign.language}</Fact>}
                {campaign.durationLabel && <Fact icon={Hourglass}>Duration {campaign.durationLabel}</Fact>}
                {campaign.ageGroup && <Fact icon={Ticket}>Entry for {campaign.ageGroup}</Fact>}
                {campaign.genre && <Fact icon={Music2}>Event type {campaign.genre}</Fact>}
                {campaign.bestSuitedFor && <Fact icon={Users}>Best suited for {campaign.bestSuitedFor}</Fact>}
              </ul>
            </section>
          )}

          {tags.length > 0 && (
            <section data-reveal="rise">
              <Heading>Highlights</Heading>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {tags.map((tag) => (
                  <Fact key={tag} icon={CheckCircle2}>
                    {tag}
                  </Fact>
                ))}
              </ul>
            </section>
          )}

          {organiser && (
            <section data-reveal="rise">
              <Heading>Organised by</Heading>
              {/* The whole card is the click target (same pattern as
                  VenueCard/RailRow above) — it opens this organiser's own
                  profile page at the site ROOT (app/[organiserSlug]/page.tsx,
                  getout.live/tamadamedia — not nested under /organiser),
                  listing every other event they've published, split into
                  Upcoming/Past. organizerName is free text, not a stable id,
                  so the link carries a clean, gapless slug
                  (lib/organiser-slug.ts) — "tamadamedia", not
                  "Tamada%20Media" — instead of the raw name; see
                  getOrganiserPageData's comment for how that slug gets
                  resolved back, and app/[organiserSlug]/page.tsx's comment
                  for the one thing living at root costs (a name that
                  slugifies to an existing top-level route, e.g. "events",
                  can never be reached this way). */}
              <Link
                href={`/${slugifyOrganiserName(organiser.name)}`}
                className="mt-4 flex items-center gap-5 rounded-card border border-outline-variant bg-surface-container-lowest p-5 transition-colors duration-quick hover:border-primary/30 hover:bg-surface-container-low"
              >
                {/* Initial rather than a stock avatar illustration: organisers
                    have no uploaded image, and a generic silhouette implies a
                    person where this is usually a company. */}
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface-container font-editorial text-headline-sm text-on-surface-variant">
                  {organiser.name.trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-ui text-body-md font-semibold text-on-surface">{organiser.name}</p>
                  {/* Real counts from your own data. No rating shown — you
                      don't collect one, and inventing a "% liked" would be
                      making a number up about a real business. */}
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-ui text-body-sm text-on-surface-variant">
                    <span>
                      <span className="font-semibold text-on-surface">{organiser.eventCount}</span>{" "}
                      {organiser.eventCount === 1 ? "event" : "events"}
                    </span>
                    {organiser.hostingSince && (
                      <span>
                        hosting since{" "}
                        <span className="font-semibold text-on-surface">
                          {formatDateIST(organiser.hostingSince)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-on-surface-variant" />
              </Link>
            </section>
          )}

          {faq.length > 0 && (
            <section data-reveal="rise">
              <Heading>Frequently asked</Heading>
              <div className="mt-4 divide-y divide-outline-variant border-y border-outline-variant">
                {faq.map((item, i) => (
                  <details key={i} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-ui text-body-md font-semibold text-on-surface [&::-webkit-details-marker]:hidden">
                      {item.question}
                      <ChevronDown className="h-4 w-4 shrink-0 text-on-surface-variant transition-transform duration-quick group-open:rotate-180" />
                    </summary>
                    <p className="mt-2.5 max-w-prose whitespace-pre-line font-ui text-body-sm leading-relaxed text-on-surface-variant">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {rules.length > 0 && (
            <section data-reveal="rise">
              <Heading>More</Heading>
              {/* Native disclosure rather than a link to another page: the
                  terms are short, and a round trip to read six bullet points
                  is a poor trade. Server-rendered, so they stay findable by
                  in-page search and crawlers. */}
              <details className="group mt-4 rounded-card border border-outline-variant bg-surface-container-lowest">
                <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <FileText className="h-4 w-4 shrink-0 text-on-surface-variant" />
                  <span className="flex-1 font-ui text-body-md font-semibold text-on-surface">
                    Terms and conditions
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-on-surface-variant transition-transform duration-quick group-open:rotate-90" />
                </summary>
                <ul className="space-y-2.5 border-t border-outline-variant p-4">
                  {rules.map((rule, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 font-ui text-body-sm leading-relaxed text-on-surface-variant"
                    >
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-on-surface-variant" />
                      {rule}
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {!!campaign.fotoowlEventId && eventPhotoAccessWindow(campaign).open && !campaign.cancelledAt && (
            <section className="rounded-2xl border border-glass-stroke bg-surface-container-low p-5">
              <Heading>Find your pics</Heading>
              <p className="mt-2 text-sm text-on-surface-variant">Find your moments using your profile photo. Available to ticket holders for 15 days after the event.</p>
              <Link href={`/campaign/${campaign.code}/photos`} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary"><Camera className="h-4 w-4" />Find your pics</Link>
            </section>
          )}
          {isPast && eventPhotos.length > 0 && (
            <section data-reveal="rise">
              <Heading>Event photos</Heading>
              <div className="mt-4">
                <EventPhotoGallery photos={eventPhotos} />
              </div>
            </section>
          )}

          {!isPast && (
            <section data-reveal="rise">
              <InterestButton
                code={campaign.code}
                initialCount={interestCount}
                initialInterested={existingInterest}
                light
              />
            </section>
          )}
        </div>

        {/* --------------------------------------------- RIGHT RAIL */}
        {/* top-24 clears the sticky site header (~72px) — top-6 parked the
            card underneath it. self-start is also load-bearing: a grid item
            stretches to its row by default, which leaves sticky no room to
            travel. max-h + overflow-y keeps the bottom of a tall rail
            reachable instead of stranding it past the fold. */}
        <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="rounded-card border border-glass-stroke bg-surface-container-lowest/80 p-5">
            <p className="eyebrow !text-[10px] text-on-surface-variant">{campaign.isPaid ? "Tickets from" : "Entry"}</p>
            <p className="mt-1 font-display text-[2.25rem] font-semibold leading-none text-on-surface">{priceLabel}</p>

            {ctaLabel ? (
              <Link
                href={`/campaign/${campaign.code}/event/register`}
                className="btn-door eyebrow mt-5 w-full"
              >
                {ctaLabel}
              </Link>
            ) : (
              <span className="eyebrow mt-5 flex w-full items-center justify-center rounded-sm border border-glass-stroke px-6 py-4 !tracking-[0.3em] text-on-surface-variant">
                {disabledLabel}
              </span>
            )}

            {campaign.fillingFast && !isPast && (
              <p className="mt-3 inline-flex rounded-full bg-primary-container/15 px-3 py-1 font-ui text-label-sm uppercase text-primary">
                Filling fast
              </p>
            )}

            <div className="mt-4 flex items-center gap-2 border-t border-outline-variant pt-4">
              <ShareButton title={campaign.name} light />
              <EventWishlistButton id={campaign.id} />
            </div>
          </div>

          {(campaign.venue || dateLabel) && (
            <div className="mt-4 divide-y divide-outline-variant overflow-hidden rounded-card border border-outline-variant bg-surface-container-lowest">
              {campaign.venue && (
                <RailRow
                  icon={MapPin}
                  title={campaign.venue}
                  subtitle={[campaign.propertyLocationAddress, campaign.city].filter(Boolean).join(", ") || null}
                  href={mapUrl}
                />
              )}
              {dateLabel && (
                <RailRow
                  icon={CalendarClock}
                  title={timeLabel ? `Starts at ${timeLabel}` : dateLabel}
                  subtitle={timeLabel ? dateLabel : null}
                />
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Mobile booking bar. The rail above scrolls away on a phone, so this
          is what keeps the CTA reachable; it hides itself on large screens
          where the sticky rail is already doing the job. */}
      <div className="lg:hidden">
        <EventStickyBar
          code={campaign.code}
          priceLabel={priceLabel}
          perPerson={campaign.isPaid}
          ctaLabel={ctaLabel}
          disabledLabel={disabledLabel}
        />
      </div>
    </>
  );
}
