import { prisma } from "@/lib/prisma";

/**
 * Aggregate-only Live Dashboard numbers for one campaign — Registration and
 * Ticket check-in counts, ticket-type-wise. Shared by the admin route
 * (app/api/campaigns/[id]/live-dashboard/route.ts) and the public,
 * access-code-gated route (app/api/public/campaigns/[code]/live-dashboard/
 * route.ts) so the two can never disagree on a number, and so the public
 * route — which must NEVER return an attendee/ticket list, only these
 * counts — has no way to accidentally inherit the admin route's list logic.
 */

export type RegistrationSummary = {
  total: number;
  checkedIn: number;
  balance: number;
  pending: number;
  rejected: number;
};

export type TicketTypeSummary = { id: string; name: string; booked: number; checkedIn: number; balance: number };

export type TicketSummary = {
  totals: { booked: number; checkedIn: number; balance: number };
  ticketTypes: TicketTypeSummary[];
};

export type LiveDashboardSummary = {
  registration: RegistrationSummary | null;
  tickets: TicketSummary | null;
};

export async function getLiveDashboardSummary(campaignId: string): Promise<LiveDashboardSummary> {
  const [registrationGroups, ticketPhaseMap, ticketGroups] = await Promise.all([
    prisma.eventRegistration.groupBy({
      by: ["status"],
      where: { campaignId },
      _count: { _all: true },
    }),
    prisma.ticketPhase.findMany({
      where: { ticketType: { campaignId } },
      select: { id: true, ticketTypeId: true, ticketType: { select: { id: true, name: true } } },
    }),
    prisma.ticket.groupBy({
      by: ["ticketPhaseId", "status"],
      where: { campaignId, status: { in: ["VALID", "CHECKED_IN"] } },
      _count: { _all: true },
    }),
  ]);

  let registration: RegistrationSummary | null = null;
  if (registrationGroups.length > 0) {
    const byStatus = new Map(registrationGroups.map((g) => [g.status, g._count._all]));
    const total = registrationGroups.reduce((n, g) => n + g._count._all, 0);
    const checkedIn = byStatus.get("CHECKED_IN") ?? 0;
    registration = {
      total,
      checkedIn,
      balance: total - checkedIn,
      pending: byStatus.get("PENDING") ?? 0,
      rejected: byStatus.get("REJECTED") ?? 0,
    };
  }

  let tickets: TicketSummary | null = null;
  if (ticketGroups.length > 0) {
    const phaseToType = new Map(ticketPhaseMap.map((p) => [p.id, p.ticketType]));
    const byType = new Map<string, { id: string; name: string; booked: number; checkedIn: number }>();
    for (const g of ticketGroups) {
      const type = phaseToType.get(g.ticketPhaseId);
      if (!type) continue; // orphaned/cross-campaign phase id — never trust it, just skip
      const entry = byType.get(type.id) || { id: type.id, name: type.name, booked: 0, checkedIn: 0 };
      entry.booked += g._count._all;
      if (g.status === "CHECKED_IN") entry.checkedIn += g._count._all;
      byType.set(type.id, entry);
    }
    const ticketTypes = Array.from(byType.values())
      .map((e) => ({ ...e, balance: e.booked - e.checkedIn }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const totals = ticketTypes.reduce(
      (acc, t) => ({ booked: acc.booked + t.booked, checkedIn: acc.checkedIn + t.checkedIn, balance: acc.balance + t.balance }),
      { booked: 0, checkedIn: 0, balance: 0 }
    );
    tickets = { totals, ticketTypes };
  }

  return { registration, tickets };
}
