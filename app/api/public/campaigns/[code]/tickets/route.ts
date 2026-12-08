import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { syncTicketTypeThrottled, remainingAllocation, urgencyLabel } from "@/lib/ticket-phases";
import { resolveTicketTypeGst } from "@/lib/gst";
import { getGstSettings } from "@/lib/gst-settings";
import { campaignBlockedReason } from "@/lib/campaign-availability";

export const dynamic = "force-dynamic";

/** Public ticket listing for the native ticket-selection screen — every
 *  active ticket type, each with its current phase (full pricing + live
 *  remaining count) if one is running and, if the admin has left "show
 *  upcoming phase pricing" on, a preview of the next phase. A type with
 *  neither — nothing on sale and nothing scheduled — is still included,
 *  with both null: the seating map needs every configured zone to draw the
 *  whole venue (see EventLayoutElement below), even the ones that currently
 *  have nothing to sell, so a customer can see the full layout rather than
 *  a venue with silent gaps in it. Booking itself stays gated purely on
 *  currentPhase being present, so this never makes anything buyable that
 *  wasn't already. Only ever shows real, currently-true numbers: statuses
 *  are resolved via syncTicketType() before anything is read, so a phase
 *  that just sold out or just started on schedule is never misreported. */
export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  try {
    const campaign = await prisma.campaign.findUnique({
      where: { code: params.code.toUpperCase() },
      include: { organization: { select: { status: true } } },
    });
    if (!campaign || campaign.status !== "LIVE") {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }
    // Independent re-check (spec section 14) — see lib/campaign-availability.ts.
    if (campaignBlockedReason(campaign)) {
      return NextResponse.json({ error: "This event is not currently available." }, { status: 404 });
    }

    const ticketTypes = await prisma.ticketType.findMany({
      where: { campaignId: campaign.id, active: true },
      orderBy: { createdAt: "asc" },
    });

    // R2-13: this is the most-visited public endpoint in the app (every
    // anonymous ticket-page load), so the sync is throttled per ticket type
    // rather than run fresh on every single request — see
    // lib/ticket-phases.ts#syncTicketTypeThrottled for why that's safe here.
    for (const type of ticketTypes) {
      await syncTicketTypeThrottled(type.id);
    }

    const gstSettings = await getGstSettings();

    // Venue map, only when the admin has switched it on. When it's off this
    // stays null and the storefront renders exactly the ticket list it always
    // has — no layout query, no behaviour change for events that don't use it.
    const layout = await prisma.eventLayout.findFirst({
      where: { campaignId: campaign.id, enabled: true },
      include: { elements: { orderBy: { zIndex: "asc" } } },
    });

    const fresh = await prisma.ticketType.findMany({
      where: { campaignId: campaign.id, active: true },
      orderBy: { createdAt: "asc" },
      include: {
        phases: {
          where: { status: { in: ["ACTIVE", "UPCOMING"] } },
          orderBy: { sequence: "asc" },
          include: { groupPackages: { where: { active: true }, orderBy: { createdAt: "asc" } } },
        },
      },
    });

    return NextResponse.json({
      ticketTypes: fresh.map((type) => {
          const active = type.phases.find((p) => p.status === "ACTIVE") ?? null;
          const next = type.phases.find((p) => p.status === "UPCOMING") ?? null;
          // No early return here — see the doc comment above. A type with
          // neither phase still comes through, with currentPhase and
          // nextPhase both null, so its zone stays on the map.

          const gst = resolveTicketTypeGst(type, campaign, gstSettings);

          return {
            id: type.id,
            name: type.name,
            description: type.description,
            // Exposed so the storefront can label prices honestly —
            // "₹1,000 incl. GST" vs "₹1,000 + GST" is a materially different
            // offer, and a customer seeing a price that grows at checkout
            // with no warning is the single most common complaint about
            // tax-exclusive ticketing.
            gst: {
              applied: gst.gstEnabled && gst.cgstRateBp + gst.sgstRateBp > 0,
              priceIncludesGst: gst.priceIncludesGst,
              cgstRateBp: gst.cgstRateBp,
              sgstRateBp: gst.sgstRateBp,
            },
            currentPhase: active
              ? {
                  id: active.id,
                  name: active.name,
                  price: active.price,
                  remaining: remainingAllocation(active),
                  maxPerOrder: active.maxPerOrder,
                  label: urgencyLabel(active),
                  groupTicketsEnabled: active.groupTicketsEnabled,
                  groupPackages: active.groupTicketsEnabled
                    ? active.groupPackages.map((g) => ({
                        id: g.id,
                        name: g.name,
                        personCount: g.personCount,
                        normalTotal: active.price * g.personCount,
                        finalPrice: g.finalPrice,
                        maxPerOrder: g.maxPerOrder,
                      }))
                    : [],
                }
              : null,
            nextPhase: next
              ? {
                  id: next.id,
                  name: next.name,
                  startsAt: next.scheduledStartAt,
                  price: type.showUpcomingPhasePricing ? next.price : null,
                  label: urgencyLabel(next),
                }
              : null,
          };
        }),

      // Structured layout, not an image — the client scales these coordinates
      // to whatever viewport it has. Availability is deliberately NOT baked in
      // here: the map derives sold-out and not-yet-on-sale from the
      // ticketTypes array above, so there is exactly one source of truth for
      // whether a ticket can be bought.
      layout: layout
        ? {
            canvasWidth: layout.canvasWidth,
            canvasHeight: layout.canvasHeight,
            elements: layout.elements.map((el: Record<string, unknown>) => ({
              id: el.id,
              elementType: el.elementType,
              shapeType: el.shapeType,
              name: el.name,
              x: el.x,
              y: el.y,
              width: el.width,
              height: el.height,
              rotation: el.rotation,
              zIndex: el.zIndex,
              ticketTypeId: el.ticketTypeId,
              markerKind: el.markerKind,
              points: el.points,
              displaySettings: el.displaySettings,
            })),
          }
        : null,
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load tickets for this event.", { exposeDetail: false });
  }
}
