import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { normalizeRegistrationFields } from "@/lib/registration-form";
import { hasBookableTicketing } from "@/lib/ticket-phases";

// This route doesn't read cookies/headers or use any dynamic Request APIs,
// so without this Next.js 14 can statically render + cache it (per code) on
// first request and keep serving that same snapshot afterward — an admin
// toggling registration on/off, changing the embed code, or the event
// filling up would never show up without a redeploy. force-dynamic makes
// every request re-query the database.
export const dynamic = "force-dynamic";

/** Public config for the event registration page — banner, description,
 *  dates, and which fields to ask for. */
export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  try {
    const campaign = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() } });

    if (!campaign || campaign.status !== "LIVE") {
      return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
    }
    // BUGFIX 2026-09-15: was `if (!campaign.eventRegistrationEnabled)` alone
    // — that flag has no admin UI to enable and doesn't reflect a paid
    // event's real Ticket Types/Phases (see lib/ticket-phases.ts#hasBookableTicketing
    // and EventPageContent.tsx's comment on the matching storefront fix).
    // This kept the whole /event/register page 404ing for every ticketed
    // event even when its ticket type/phase was correctly ACTIVE.
    if (!campaign.eventRegistrationEnabled && !(await hasBookableTicketing(campaign.id))) {
      return NextResponse.json({ error: "Event registration isn't open for this campaign." }, { status: 404 });
    }

    let isFull = false;
    if (campaign.eventMaxRegistrations != null) {
      const registrationCount = await prisma.eventRegistration.count({ where: { campaignId: campaign.id } });
      isFull = registrationCount >= campaign.eventMaxRegistrations;
    }

    return NextResponse.json({
      campaign: {
        id: campaign.id,
        code: campaign.code,
        name: campaign.name,
        logoUrl: campaign.logoUrl,
        eventBannerUrl: campaign.eventBannerUrl,
        // Same fallback the event details page uses — a wide 16:9 hero if
        // the admin uploaded one, else the tall storefront poster. Reused
        // here so the ticket-selection step's poster panel matches the
        // details page it followed on from, instead of duplicating a fetch.
        eventDetailBannerUrl: campaign.eventDetailBannerUrl || campaign.eventBannerUrl,
        eventBookingBannerUrl:
          campaign.eventBookingBannerUrl || campaign.eventDetailBannerUrl || campaign.eventBannerUrl,
        eventDescription: campaign.eventDescription,
        eventAgeFieldEnabled: campaign.eventAgeFieldEnabled,
        eventCustomFields: normalizeRegistrationFields(campaign.eventCustomFields),
        eventMaxAttendeesPerRegistration: campaign.eventMaxAttendeesPerRegistration,
        otpVerificationRequired: campaign.otpVerificationRequired,
        // The external ticket/payment embed is retired. Its admin field has
        // been removed and ticketing is native to this platform, so neither
        // the raw snippet nor the parsed redirect URL is served any more —
        // a campaign row with a leftover value simply has no effect. The
        // column is kept (no destructive migration) so the old value stays
        // recoverable if it's ever needed.
        startDate: campaign.startDate,
        endDate: campaign.endDate,
        themeColor: campaign.themeColor,
        isFull,
        // Same event-detail fields the event details page shows — exposed
        // here too so the post-verification ticket step can render the
        // same poster/venue/highlights context inline instead of the
        // participant losing it after clicking through to register.
        venue: campaign.venue,
        organizerName: campaign.organizerName,
        category: campaign.category,
        genre: campaign.genre,
        language: campaign.language,
        durationLabel: campaign.durationLabel,
        bestSuitedFor: campaign.bestSuitedFor,
        tags: campaign.tags,
        fillingFast: campaign.fillingFast,
        isPaid: campaign.isPaid,
        priceAmount: campaign.priceAmount,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load this event.", { exposeDetail: false });
  }
}
