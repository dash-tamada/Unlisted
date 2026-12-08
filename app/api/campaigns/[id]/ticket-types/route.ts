import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, hasCapability, CAPABILITIES } from "@/lib/permissions";
import { syncTicketType, remainingAllocation } from "@/lib/ticket-phases";
import { writeAuditLog } from "@/lib/audit";

// Ticket types ("General", "VIP") — the top level of the native ticketing
// hierarchy added in Phase 1's schema. Each type owns one or more
// TicketPhase rows (pricing/allocation windows); phases own optional
// GroupTicketPackage bundles. This route lists/creates types for one
// campaign; phases and group packages have their own nested routes.

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const ticketTypes = await prisma.ticketType.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
    include: {
      phases: {
        orderBy: { sequence: "asc" },
        include: { groupPackages: { orderBy: { createdAt: "asc" } } },
      },
    },
  });

  // Resolve lazy status transitions (scheduled activation, sell-out,
  // auto-advance, expired-hold release) before returning numbers an admin
  // will read as current truth.
  for (const type of ticketTypes) {
    await syncTicketType(type.id);
  }

  const fresh = await prisma.ticketType.findMany({
    where: { campaignId: params.id },
    orderBy: { createdAt: "asc" },
    include: {
      phases: {
        orderBy: { sequence: "asc" },
        include: { groupPackages: { orderBy: { createdAt: "asc" } } },
      },
      // Which gate(s) this type's holders may enter through (TicketTypeGate)
      // — surfaced here so the admin UI can show/edit it right alongside the
      // type itself, instead of needing a separate lookup.
      gates: { include: { gate: { select: { id: true, name: true } } } },
    },
  });

  // Revenue is gated separately from the phase config this route otherwise
  // returns. MANAGE_TICKET_PHASES is "can set up pricing tiers"; being able
  // to read what the event has actually taken is VIEW_ORDERS, which is a
  // deliberately separate grant on the Users page. A platform admin has
  // both, so this only ever withholds figures from a scoped staff account.
  const maySeeRevenue = auth.actor.kind !== "staff" || hasCapability(auth.actor, CAPABILITIES.VIEW_ORDERS);

  // Only PAID orders count as sale. Deliberately NOT derived from
  // TicketPhase.soldCount, which is committed inventory — it also contains
  // checkouts still inside their hold window, and money that hasn't landed
  // isn't revenue. That's why this figure can legitimately sit below the
  // sold count shown next to it.
  const revenueByPhase = new Map<string, { paise: number; tickets: number; orders: number }>();
  if (maySeeRevenue) {
    const rows = await prisma.order.groupBy({
      by: ["ticketPhaseId"],
      where: { campaignId: params.id, status: "PAID" },
      _sum: { totalPaise: true, quantity: true },
      _count: { _all: true },
    });
    for (const row of rows) {
      revenueByPhase.set(row.ticketPhaseId, {
        paise: row._sum.totalPaise ?? 0,
        tickets: row._sum.quantity ?? 0,
        orders: row._count._all,
      });
    }
  }

  return NextResponse.json({
    maySeeRevenue,
    ticketTypes: fresh.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      showUpcomingPhasePricing: t.showUpcomingPhasePricing,
      active: t.active,
      gstEnabled: t.gstEnabled,
      cgstRateBp: t.cgstRateBp,
      sgstRateBp: t.sgstRateBp,
      priceIncludesGst: t.priceIncludesGst,
      hsnSacCode: t.hsnSacCode,
      gates: t.gates.map((g) => ({ id: g.gate.id, name: g.gate.name })),
      phases: t.phases.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        scheduledStartAt: p.scheduledStartAt,
        scheduledEndAt: p.scheduledEndAt,
        activatedAt: p.activatedAt,
        allocation: p.allocation,
        soldCount: p.soldCount,
        remaining: remainingAllocation(p),
        price: p.price,
        maxPerOrder: p.maxPerOrder,
        status: p.status,
        autoAdvanceEnabled: p.autoAdvanceEnabled,
        sequence: p.sequence,
        groupTicketsEnabled: p.groupTicketsEnabled,
        groupPackages: p.groupPackages,
        // Paise, not rupees — the phase `price` above is a whole-rupee
        // figure, but an order total carries GST and coupon maths that only
        // reconciles at paise precision.
        paidRevenuePaise: revenueByPhase.get(p.id)?.paise ?? 0,
        paidTickets: revenueByPhase.get(p.id)?.tickets ?? 0,
        paidOrders: revenueByPhase.get(p.id)?.orders ?? 0,
      })),
    })),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() || null : null;
  if (name.length < 1) return NextResponse.json({ error: "Ticket type name is required." }, { status: 400 });

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  // New ticket types start UNCONFIGURED for GST (gstEnabled false), which
  // means "follow the platform default" — resolveTicketTypeGst() reads the
  // live SiteSettings rate for them. Deliberately not copied in here: copying
  // would freeze whatever the rate happened to be at creation time, so a
  // later rate correction in Settings would silently fail to apply to types
  // created before it. A type only stops following the default when an admin
  // explicitly overrides it on the event's GST tab.
  const ticketType = await prisma.ticketType.create({
    data: { campaignId: params.id, name, description },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "TICKET_TYPE_CREATED",
    entityType: "TicketType",
    entityId: ticketType.id,
    campaignId: params.id,
    after: { name: ticketType.name },
  });

  return NextResponse.json({ ticketType }, { status: 201 });
}
