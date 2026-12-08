import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { getGstSettings } from "@/lib/gst-settings";
import { eventMissingGstRate, parsePercentToBp, resolvePlaceOfSupply, stateNameForCode } from "@/lib/gst";

/**
 * This event's GST treatment: the CGST/SGST rate, inclusive vs exclusive
 * pricing, the SAC code and the place of supply.
 *
 * The invoicing entity's identity (GSTIN, legal name, invoice series) is NOT
 * editable here — it belongs to the company, is the same for every event, and
 * is managed by a platform Super Admin in Admin -> Settings. It's returned
 * read-only so an Event Partner can see what will appear on their buyers'
 * invoices without being able to change it.
 *
 * Gated behind MANAGE_TICKET_PHASES: the rate changes what a ticket costs, so
 * anyone trusted to set ticket prices is the person who sets the tax on them.
 */

const CAMPAIGN_GST_SELECT = {
  id: true,
  cgstRateBp: true,
  sgstRateBp: true,
  priceIncludesGst: true,
  hsnSacCode: true,
  placeOfSupplyCode: true,
  placeOfSupplyName: true,
};

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: CAMPAIGN_GST_SELECT });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const settings = await getGstSettings();

    const ticketTypes = await prisma.ticketType.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, gstEnabled: true, cgstRateBp: true, sgstRateBp: true, priceIncludesGst: true, hsnSacCode: true },
    });

    const invoicedOrderCount = await prisma.order.count({
      where: { campaignId: params.id, invoiceNumber: { not: null } },
    });

    return NextResponse.json({
      // Read-only. Lets the event tab show which GSTIN its invoices carry,
      // and whether GST is switched on for the platform at all.
      platform: settings,
      campaign,
      effectivePlaceOfSupply: resolvePlaceOfSupply(campaign),
      ticketTypes,
      invoicedOrderCount,
      // The one configuration gap that silently sells untaxed tickets:
      // GST on for the company, but this event never given a rate. Computed
      // server-side so every surface that shows it agrees on the rule.
      missingRate: eventMissingGstRate(campaign, settings, ticketTypes),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load GST settings for this event.");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const before = await prisma.campaign.findUnique({ where: { id: params.id }, select: CAMPAIGN_GST_SELECT });
    if (!before) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const data: {
      cgstRateBp?: number;
      sgstRateBp?: number;
      priceIncludesGst?: boolean;
      hsnSacCode?: string | null;
      placeOfSupplyCode?: string | null;
      placeOfSupplyName?: string | null;
    } = {};

    // Percentages arrive as human-typed strings ("2.5") and become basis
    // points here, at the boundary — nothing downstream ever handles a
    // fractional percent.
    if (body.cgstPercent !== undefined) {
      const bp = parsePercentToBp(body.cgstPercent);
      if (bp === null) return NextResponse.json({ error: "Enter a valid CGST percentage between 0 and 50." }, { status: 400 });
      data.cgstRateBp = bp;
    }
    if (body.sgstPercent !== undefined) {
      const bp = parsePercentToBp(body.sgstPercent);
      if (bp === null) return NextResponse.json({ error: "Enter a valid SGST percentage between 0 and 50." }, { status: 400 });
      data.sgstRateBp = bp;
    }

    if (typeof body.priceIncludesGst === "boolean") data.priceIncludesGst = body.priceIncludesGst;

    if (body.hsnSacCode !== undefined) {
      const sac = typeof body.hsnSacCode === "string" ? body.hsnSacCode.trim() : "";
      data.hsnSacCode = sac || null;
    }

    if (body.placeOfSupplyCode !== undefined) {
      const code = typeof body.placeOfSupplyCode === "string" ? body.placeOfSupplyCode.trim() : "";
      if (code) {
        const name = stateNameForCode(code);
        if (!name) return NextResponse.json({ error: "Select a valid place of supply." }, { status: 400 });
        data.placeOfSupplyCode = code;
        data.placeOfSupplyName = name;
      } else {
        data.placeOfSupplyCode = null;
        data.placeOfSupplyName = null;
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }

    const campaign = await prisma.campaign.update({ where: { id: params.id }, data, select: CAMPAIGN_GST_SELECT });

    await writeAuditLog({
      actor: auth.actor,
      action: "CAMPAIGN_GST_UPDATED",
      entityType: "Campaign",
      entityId: params.id,
      campaignId: params.id,
      before,
      after: data,
    });

    const settings = await getGstSettings();
    const ticketTypes = await prisma.ticketType.findMany({
      where: { campaignId: params.id },
      select: { gstEnabled: true, cgstRateBp: true, sgstRateBp: true },
    });

    return NextResponse.json({
      campaign,
      effectivePlaceOfSupply: resolvePlaceOfSupply(campaign),
      missingRate: eventMissingGstRate(campaign, settings, ticketTypes),
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update GST settings.");
  }
}
