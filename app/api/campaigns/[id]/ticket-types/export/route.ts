import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, hasCapability, CAPABILITIES } from "@/lib/permissions";
import { buildExportBuffer, ExportFormat } from "@/lib/export";
import { toResponseBody } from "@/lib/binary-response";
import { syncTicketType, remainingAllocation } from "@/lib/ticket-phases";
import { paiseToRupeeNumber } from "@/lib/gst";
import { format as formatDate } from "date-fns";

/**
 * Phase-by-phase sales report: one row per pricing phase, with what was
 * allocated to it, what has gone out of it, and what it took.
 *
 * Distinct from the Orders export next door, which is one row per purchase.
 * That answers "who bought"; this answers "how did each tier perform" — the
 * question you ask when deciding what to allocate to Early Bird next time.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const format = (req.nextUrl.searchParams.get("format") || "xlsx") as ExportFormat;

    // Same gate as the on-screen figures — see the ticket-types GET route.
    const maySeeRevenue = auth.actor.kind !== "staff" || hasCapability(auth.actor, CAPABILITIES.VIEW_ORDERS);

    const types = await prisma.ticketType.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    // Resolve lazy transitions first, so a phase whose window closed
    // overnight is reported as COMPLETED with its carried-over allocation
    // settled, rather than frozen at whatever the last page view saw.
    for (const type of types) {
      await syncTicketType(type.id);
    }

    const fresh = await prisma.ticketType.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "asc" },
      include: { phases: { orderBy: { sequence: "asc" } } },
    });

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

    const STATUS_LABELS: Record<string, string> = {
      UPCOMING: "Upcoming",
      ACTIVE: "Active",
      SOLD_OUT: "Sold Out",
      COMPLETED: "Completed",
      DISABLED: "Disabled",
    };

    const headers = [
      "Ticket Type",
      "Phase",
      "Sequence",
      "Status",
      "Window Start",
      "Window End",
      "Price (₹)",
      "Allocation",
      "Committed",
      "Remaining",
      ...(maySeeRevenue ? ["Paid Orders", "Tickets Paid", "Sale (₹)"] : []),
    ];

    const rows: (string | number)[][] = [];
    for (const type of fresh) {
      for (const phase of type.phases) {
        const revenue = revenueByPhase.get(phase.id);
        rows.push([
          type.name,
          phase.name,
          phase.sequence,
          STATUS_LABELS[phase.status] || phase.status,
          formatDate(phase.scheduledStartAt, "yyyy-MM-dd HH:mm"),
          formatDate(phase.scheduledEndAt, "yyyy-MM-dd HH:mm"),
          phase.price,
          phase.allocation,
          phase.soldCount,
          remainingAllocation(phase),
          ...(maySeeRevenue ? [revenue?.orders ?? 0, revenue?.tickets ?? 0, paiseToRupeeNumber(revenue?.paise ?? 0)] : []),
        ]);
      }
    }

    // A totals row, because the first thing anyone does with this sheet is
    // add the columns up. "Committed" and "Allocation" are summed across
    // phases, which is the same arithmetic the panel header shows.
    if (rows.length > 0) {
      const totalAllocation = fresh.reduce(
        (n, t) => n + t.phases.reduce((m, p) => (p.status === "DISABLED" ? m : m + p.allocation), 0),
        0
      );
      const totalCommitted = fresh.reduce((n, t) => n + t.phases.reduce((m, p) => m + p.soldCount, 0), 0);
      const totalRevenue = [...revenueByPhase.values()].reduce((n, r) => n + r.paise, 0);
      const totalPaidTickets = [...revenueByPhase.values()].reduce((n, r) => n + r.tickets, 0);
      const totalPaidOrders = [...revenueByPhase.values()].reduce((n, r) => n + r.orders, 0);
      rows.push([
        "TOTAL",
        "",
        "",
        "",
        "",
        "",
        "",
        totalAllocation,
        totalCommitted,
        Math.max(0, totalAllocation - totalCommitted),
        ...(maySeeRevenue ? [totalPaidOrders, totalPaidTickets, paiseToRupeeNumber(totalRevenue)] : []),
      ]);
    }

    const { buffer, contentType, extension } = buildExportBuffer(headers, rows, "Phase Sales", format);

    return new NextResponse(toResponseBody(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${campaign.code}-phase-sales.${extension}"`,
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not export phase sales.");
  }
}
