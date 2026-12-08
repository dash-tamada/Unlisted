import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ATTENDEES);
  if ("error" in auth) return auth.error;

  const [registrations, campaign] = await Promise.all([
    prisma.eventRegistration.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.campaign.findUnique({ where: { id: params.id }, select: { startDate: true } }),
  ]);

  // A registration's linked native ticket order, if it has one (see
  // Order.eventRegistrationId) — a registration is auto-approved the
  // instant someone registers, well before they've picked a ticket type
  // and paid, so this is the only reliable way for the Actions column to
  // tell "just registered" apart from "actually bought a ticket", and to
  // offer Cancel & Refund (components/admin/EventRegistrationPanel.tsx)
  // only where there's a real payment to refund.
  const orders =
    registrations.length > 0
      ? await prisma.order.findMany({
          where: { eventRegistrationId: { in: registrations.map((r) => r.id) }, status: { in: ["PAID", "CANCEL_PENDING", "CANCELLED"] } },
          select: { id: true, eventRegistrationId: true, status: true, totalPaise: true, refundInitiatedPaise: true },
        })
      : [];
  const orderByRegistrationId = new Map(orders.map((o) => [o.eventRegistrationId as string, o]));

  const cancellable =
    !campaign?.startDate || Date.now() < campaign.startDate.getTime() - 24 * 60 * 60 * 1000;

  return NextResponse.json({
    registrations: registrations.map((r) => {
      const order = orderByRegistrationId.get(r.id) || null;
      return {
        ...r,
        order: order
          ? {
              id: order.id,
              status: order.status,
              totalPaise: order.totalPaise,
              refundInitiatedPaise: order.refundInitiatedPaise,
              cancellable: order.status === "PAID" && cancellable,
            }
          : null,
      };
    }),
  });
}
