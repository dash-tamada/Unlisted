import Link from "next/link";
import { formatDateIST, formatTimeIST } from "@/lib/ist-time";
import {
  Calendar,
  Clock,
  Hourglass,
  Users,
  Languages,
  Music2,
  MapPin,
  ArrowUpRight,
  CheckCircle2,
  Camera,
} from "lucide-react";
import { ShareButton } from "@/components/public/ShareButton";
import { EventWishlistButton } from "@/components/public/EventWishlistButton";
import { EventDetailsBackButton } from "@/components/public/EventDetailsBackButton";
import { InterestButton } from "@/components/public/InterestButton";
import { EventPhotoGallery } from "@/components/public/EventPhotoGallery";
import { AnalyticsPageViewTracker } from "@/components/public/AnalyticsPageViewTracker";
import { cn } from "@/lib/cn";
import type { EventDetailsData } from "@/lib/event-details";
import { eventPhotoAccessWindow } from "@/lib/fotoowl-shared";

/** A small pill stat — date, time, venue. When `href` is set (the venue
 *  pill, linking to Google Maps directions) it renders as a clickable KPI:
 *  an actual link with a hover lift and a trailing arrow to signal it's
 *  tappable, rather than a plain static badge. */
function Pill({
  icon: Icon,
  children,
  href,
}: {
  icon: React.ElementType;
  children: React.ReactNode;
  href?: string | null;
}) {
  const className = cn(
    "flex items-center gap-1.5 rounded-full bg-primary-container/15 px-3.5 py-1.5 text-xs font-semibold text-primary transition-all duration-200",
    href && "hover:-translate-y-0.5 hover:bg-primary-container/25 hover:shadow-[0_8px_16px_-8px_rgba(255,87,11,0.45)] active:translate-y-0"
  );

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        <Icon className="h-3.5 w-3.5" />
        {children}
        <ArrowUpRight className="h-3 w-3 opacity-60" />
      </a>
    );
  }

  return (
    <span className={className}>
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

/** The whole card is the click target when a maps link is available — no
 *  separate "Directions" text, tapping anywhere on it opens Google Maps. */
function VenueCard({ venue, mapUrl }: { venue: string; mapUrl: string | null }) {
  const Wrapper = mapUrl ? "a" : "div";
  const linkProps = mapUrl ? { href: mapUrl, target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <Wrapper
      {...linkProps}
      className={cn(
        "mt-5 flex items-center gap-3 rounded-2xl border border-glass-stroke bg-surface-container p-4 transition-all duration-200",
        mapUrl && "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_10px_20px_-12px_rgba(255,87,11,0.35)] active:translate-y-0"
      )}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container/15 text-primary">
        <MapPin className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">Venue</p>
        <p className="mt-0.5 text-sm font-semibold text-on-surface">{venue}</p>
      </div>
      {mapUrl && <ArrowUpRight className="h-4 w-4 shrink-0 text-primary/60" />}
    </Wrapper>
  );
}

function MetaRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container/15 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-on-surface-variant">{label}</p>
        <p className="text-sm font-semibold text-on-surface">{value}</p>
      </div>
    </div>
  );
}

/** The two-column "magazine card" itself — full-height hero image on the
 *  left with overlaid controls, event info + booking on the right. Rendered
 *  by two different routes: the real page (variant="page", full StorefrontHeader
 *  + Footer around it, direct visits/refresh/share) and the intercepted
 *  @modal route (variant="modal", floating over whatever page you clicked
 *  from). Keeping this markup in one place means the two never drift apart. */
export function EventDetailsContent({
  campaign,
  isPast,
  interestCount,
  existingInterest,
  eventPhotos,
  startingTicketPrice,
  hasBookableTicketing,
  variant,
}: EventDetailsData & { variant: "page" | "modal" }) {
  const tags = Array.isArray(campaign.tags) ? (campaign.tags as string[]) : [];
  const bannerUrl = campaign.eventDetailBannerUrl || campaign.eventBannerUrl;
  const mapUrl = campaign.venue
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campaign.venue)}`
    : null;
  // campaign.priceAmount is a flat, admin-set price; when it's not set (an
  // event sold purely through native ticket types/phases), fall back to the
  // real lowest currently-buyable ticket price instead of a "—" placeholder.
  const resolvedPrice = campaign.priceAmount ?? startingTicketPrice;
  const priceLabel = campaign.isPaid ? (resolvedPrice != null ? `₹${resolvedPrice}` : "See tickets") : "Free";
  const category = campaign.category || campaign.genre || tags[0] || null;
  // Formatted in fixed IST (not the server process's own timezone) — see
  // lib/ist-time.ts. Vercel's Node runtime defaults to UTC, which made
  // this page (a Server Component, so this never re-renders in the
  // visitor's browser) show event times ~5.5 hours off, e.g. a 10:30 PM
  // event badged as "5:00 PM".
  const dateBadge = campaign.startDate ? formatDateIST(campaign.startDate) : null;
  const timeBadge = campaign.startDate ? `${formatTimeIST(campaign.startDate)} onw.` : null;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[28px] border border-glass-stroke bg-surface-container-lowest shadow-[0_30px_60px_-30px_rgba(255,84,0,0.3)] lg:grid lg:grid-cols-2",
        // Pin the whole card to a fixed, comfortably-smaller-than-viewport
        // height so it always sits the same compact size — whether you got
        // here via the popup or a direct visit/refresh — instead of growing
        // to fit whatever content this particular event has. Excess content
        // scrolls inside the right column instead of growing the card.
        "lg:h-[min(82vh,720px)]"
      )}
    >
      <AnalyticsPageViewTracker campaignId={campaign.id} />
      {/* LEFT — full-height hero image with overlaid controls. */}
      <div className="relative aspect-[4/5] w-full overflow-hidden sm:aspect-[16/9] lg:aspect-auto lg:h-full">
        {bannerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bannerUrl} alt={campaign.name} className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary-container to-[#2a0c16] px-6 text-center text-sm font-medium text-white/80">
            {campaign.name}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/40" />

        <div className="absolute inset-x-4 top-4 flex items-center justify-between sm:inset-x-6 sm:top-6">
          <EventDetailsBackButton variant={variant} />
          <div className="flex items-center gap-2">
            <ShareButton title={campaign.name} />
            <EventWishlistButton id={campaign.id} />
          </div>
        </div>

        <div className="absolute inset-x-5 bottom-5 sm:inset-x-6 sm:bottom-6">
          {category && (
            <span className="inline-block rounded-full bg-primary-container px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              {category}
            </span>
          )}
          <h1 className="mt-3 line-clamp-3 font-editorial text-2xl font-extrabold uppercase leading-[1.05] text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.7)] sm:text-3xl">
            {campaign.name}
          </h1>
          {campaign.organizerName && (
            <p className="mt-1.5 text-sm font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
              By {campaign.organizerName}
            </p>
          )}
        </div>
      </div>

      {/* RIGHT — info panel. In modal mode it matches the card's fixed
          height and scrolls internally if content overflows it, so the
          card itself never grows past the capped size above; in page mode
          it just flows naturally with the rest of the page. */}
      <div className="flex flex-col p-5 sm:p-7 lg:p-8 lg:h-full lg:overflow-y-auto">
        <div className="flex flex-wrap gap-2">
          {dateBadge && <Pill icon={Calendar}>{dateBadge}</Pill>}
          {timeBadge && <Pill icon={Clock}>{timeBadge}</Pill>}
          {campaign.fillingFast && (
            <span className="flex items-center gap-1.5 rounded-full bg-gold-400/20 px-3.5 py-1.5 text-xs font-semibold text-gold-600">
              Filling Fast
            </span>
          )}
        </div>

        {campaign.venue && (
          <VenueCard venue={campaign.venue} mapUrl={mapUrl} />
        )}

        <div className="mt-6">
          <h2 className="font-editorial text-base font-bold uppercase tracking-wide text-on-surface">About This Event</h2>
          {campaign.eventDescription ? (
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-on-surface-variant">{campaign.eventDescription}</p>
          ) : (
            <p className="mt-2 text-sm text-on-surface-variant">No description added for this event yet.</p>
          )}
        </div>

        {tags.length > 0 && (
          <div className="mt-6">
            <h2 className="font-editorial text-base font-bold uppercase tracking-wide text-on-surface">Highlights</h2>
            <ul className="mt-3 space-y-2.5">
              {tags.map((tag) => (
                <li key={tag} className="flex items-center gap-2.5 text-sm text-on-surface-variant">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> {tag}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(campaign.genre || campaign.language || campaign.durationLabel || campaign.bestSuitedFor) && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {campaign.genre && <MetaRow icon={Music2} label="Event Type" value={campaign.genre} />}
            {campaign.language && <MetaRow icon={Languages} label="Language" value={campaign.language} />}
            {campaign.durationLabel && <MetaRow icon={Hourglass} label="Duration" value={campaign.durationLabel} />}
            {campaign.bestSuitedFor && <MetaRow icon={Users} label="Best Suited For" value={campaign.bestSuitedFor} />}
          </div>
        )}

        {!isPast && (
          <div className="mt-6">
            {/* No `light` prop here — the card background is now dark
                (surface-container-lowest), so InterestButton's default
                dark-theme styling (text-white/50, border-white/20) is the
                correct match; `light` is for the older white/cream cards. */}
            <InterestButton code={campaign.code} initialCount={interestCount} initialInterested={existingInterest} />
          </div>
        )}

        {!!campaign.fotoowlEventId && eventPhotoAccessWindow(campaign).open && !campaign.cancelledAt && (
          <Link href={`/campaign/${campaign.code}/photos`} className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary"><Camera className="h-4 w-4" />Find your pics</Link>
        )}
        {isPast && (
          <div className="mt-6">
            <h2 className="flex items-center gap-2 font-editorial text-base font-bold uppercase tracking-wide text-on-surface">
              <Camera className="h-4 w-4 text-primary" /> Event Photos
            </h2>
            <EventPhotoGallery photos={eventPhotos} />
          </div>
        )}

        {/* Price + booking bar — pinned to the bottom of the card on
            desktop where the grid stretches this column to match the
            image's height; simply follows the content on mobile. */}
        <div className="mt-8 flex items-center justify-between gap-4 border-t border-glass-stroke pt-5 sm:mt-auto">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">{isPast ? "Price" : "From"}</p>
            <p className="truncate font-editorial text-xl font-extrabold text-on-surface">
              {priceLabel}
              {campaign.isPaid && <span className="ml-1 text-xs font-semibold text-on-surface-variant">per person</span>}
            </p>
          </div>

          {isPast ? (
            <span className="shrink-0 rounded-full bg-surface-container px-6 py-3.5 text-sm font-semibold text-on-surface-variant">
              Event Ended
            </span>
          ) : hasBookableTicketing || campaign.eventRegistrationEnabled ? (
            // BUGFIX 2026-09-15: was `campaign.eventRegistrationEnabled`
            // alone — see EventPageContent.tsx's comment on the same fix;
            // that flag has no admin UI to turn on and doesn't reflect a
            // paid event's real Ticket Types/Phases.
            //
            // A dedicated @modal intercepting route now exists for
            // /event/register, so a normal <Link> click correctly renders
            // it as a nested popup over whatever's currently showing
            // (including the event-details modal) — and lets the browser
            // back button pop cleanly back through the modal stack instead
            // of forcing a full page reload.
            <Link
              href={`/campaign/${campaign.code}/event/register`}
              className="shrink-0 rounded-full bg-primary-container px-8 py-3.5 text-sm font-bold text-white shadow-[0_14px_28px_-10px_rgba(255,87,11,0.55)] transition-all active:scale-[0.98] hover:bg-primary hover:text-on-primary"
            >
              {campaign.isPaid ? "Book Now" : "Register Now"}
            </Link>
          ) : (
            <span className="shrink-0 rounded-full bg-surface-container px-6 py-3.5 text-sm font-semibold text-on-surface-variant">
              Opening Soon
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
