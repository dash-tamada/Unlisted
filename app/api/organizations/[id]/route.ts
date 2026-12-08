import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { prismaErrorResponse } from "@/lib/prisma-error";

/** Super Admin's single-partner detail view (spec section 21) —
 *  Partner Name / Company / Contact / Account Status / Company Setup
 *  Status / event counts / sales / revenue, plus the team roster.
 *  requirePlatformAdminSession() explicitly rejects an Event Partner/
 *  Partner Admin session — an org actor reaches their own profile through
 *  /api/organizations/me instead, never this route. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const org = await prisma.organization.findUnique({
    where: { id: params.id },
    include: {
      campaigns: {
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, status: true, approvalStatus: true, startDate: true, createdAt: true },
      },
      members: {
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, mobile: true, role: true, createdAt: true },
      },
    },
  });
  if (!org) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  const campaignIds = org.campaigns.map((c) => c.id);
  const orderAgg = campaignIds.length
    ? await prisma.order.aggregate({
        where: { campaignId: { in: campaignIds }, status: "PAID" },
        _sum: { totalPaise: true, quantity: true },
        _count: true,
      })
    : { _sum: { totalPaise: 0, quantity: 0 }, _count: 0 };

  return NextResponse.json({
    organization: {
      id: org.id,
      name: org.name,
      logoUrl: org.logoUrl,
      contactName: org.contactName,
      contactMobile: org.contactMobile,
      contactEmail: org.contactEmail,
      businessAddress: org.businessAddress,
      city: org.city,
      state: org.state,
      pincode: org.pincode,
      status: org.status,
      companySetupCompleted: !!org.companySetupCompletedAt,
      createdAt: org.createdAt,
      whatsappUtilityRatePaise: org.whatsappUtilityRatePaise,
      whatsappMarketingRatePaise: org.whatsappMarketingRatePaise,
      whatsappBroadcastRatePaise: org.whatsappBroadcastRatePaise,
    },
    stats: {
      totalEvents: org.campaigns.length,
      liveEvents: org.campaigns.filter((c) => c.status === "LIVE").length,
      pendingApprovalEvents: org.campaigns.filter((c) => c.approvalStatus === "PENDING_APPROVAL" || c.approvalStatus === "PENDING_REAPPROVAL").length,
      ticketsSold: orderAgg._sum.quantity || 0,
      orderCount: orderAgg._count,
      revenue: (orderAgg._sum.totalPaise || 0) / 100,
    },
    events: org.campaigns,
    team: org.members,
  });
}

/** Super Admin sets this organizer's own WhatsApp Custom Message rates
 *  (Organization.whatsappUtilityRatePaise/whatsappMarketingRatePaise) —
 *  overriding the platform default (see /api/settings/whatsapp) for this
 *  one organizer only. Passing `null` for either clears that override back
 *  to "use the platform default", rather than setting a rate of zero. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const org = await prisma.organization.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!org) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  function parseRateRupees(value: unknown): { ok: true; paise: number | null } | { ok: false } {
    if (value === null) return { ok: true, paise: null };
    if (typeof value === "number" && !Number.isNaN(value) && value >= 0) {
      return { ok: true, paise: Math.round(value * 100) };
    }
    return { ok: false };
  }

  const utility = parseRateRupees(body.whatsappUtilityRateRupees);
  const marketing = parseRateRupees(body.whatsappMarketingRateRupees);
  const broadcast = parseRateRupees(body.whatsappBroadcastRateRupees);
  if (!utility.ok || !marketing.ok || !broadcast.ok) {
    return NextResponse.json(
      { error: "Rates must be a number (₹, 0 or more), or null to clear the override." },
      { status: 400 }
    );
  }

  try {
    const updated = await prisma.organization.update({
      where: { id: params.id },
      data: {
        whatsappUtilityRatePaise: utility.paise,
        whatsappMarketingRatePaise: marketing.paise,
        whatsappBroadcastRatePaise: broadcast.paise,
      },
      select: { whatsappUtilityRatePaise: true, whatsappMarketingRatePaise: true, whatsappBroadcastRatePaise: true },
    });
    return NextResponse.json({ organization: updated });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update this partner's WhatsApp messaging rates.");
  }
}

/** Permanently deletes an Event Partner (Super Admin only). The partner's
 *  events, lucky draws, registration forms, and staff accounts are NOT
 *  deleted — their organizationId is set to null by the DB (SET NULL), so
 *  they detach to the platform rather than disappearing. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const admin = await requirePlatformAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const org = await prisma.organization.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!org) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  try {
    await prisma.organization.delete({ where: { id: params.id } });
  } catch (err) {
    return prismaErrorResponse(err, "Could not delete this partner.");
  }
  return NextResponse.json({ success: true });
}
