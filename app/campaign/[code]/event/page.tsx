import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { AdCarousel } from "@/components/public/AdCarousel";
import { Footer } from "@/components/public/Footer";
import { EventPageContent } from "@/components/public/EventPageContent";
import { getEventDetailsData } from "@/lib/event-details";

// The "real" route — a direct visit, a hard refresh, or a shared link.
// Clicking an event card from inside the app instead hits the intercepting
// route at app/@modal/(...)campaign/[code]/event/page.tsx, which renders
// EventDetailsContent as a compact popup. The two share getEventDetailsData
// but deliberately NOT their layout: a popup over the homepage and a
// destination page want different shapes. See EventPageContent's own note.
// Event data is read fresh on every request. Without this Next.js is free to
// cache the rendered output, and an event page is exactly the wrong thing to
// serve stale: price, sold-out state, phase changes and artwork all move
// while the page sits in a cache. It is also why the banner appeared only
// after a hard refresh — a click replayed a payload rendered before the row
// was updated.
export const dynamic = "force-dynamic";

export default async function EventDetailsPage({ params }: { params: { code: string } }) {
  const data = await getEventDetailsData(params.code);

  if (!data) {
    return (
      <div className="min-h-dvh bg-background font-sans text-on-background antialiased">
        <StorefrontHeader />
        <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
          <p className="font-ui text-body-md text-on-surface-variant">This event isn&apos;t available right now.</p>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh bg-background font-sans text-on-background antialiased">
      <StorefrontHeader />

      <div className="mx-auto w-full max-w-5xl px-4 pt-5 sm:px-6">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 font-ui text-label-md text-on-surface-variant transition-colors duration-quick hover:text-on-surface"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Back to events
        </Link>
      </div>

      <EventPageContent {...data} />

      <AdCarousel placement="EVENT_DETAILS" />
      <Footer />
    </div>
  );
}
