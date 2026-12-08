import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

const DISCOUNT_TYPES = ["FIXED_AMOUNT", "PERCENTAGE", "CUSTOM_PRICE"] as const;

/** Resolves the package's actual charged price server-side rather than
 *  trusting a client-computed number, so a later change to how discounts
 *  are calculated can't retroactively make sense of (or invalidate)
 *  already-saved packages — the number this returns is what gets stored
 *  in finalPrice and never recomputed at read time. */
function resolveFinalPrice(discountType: string, discountValue: number | null, finalPriceInput: number | null, unitPrice: number, personCount: number): number | null {
  const normalTotal = unitPrice * personCount;
  if (discountType === "FIXED_AMOUNT") {
    if (discountValue == null || discountValue < 0) return null;
    return Math.max(0, normalTotal - discountValue);
  }
  if (discountType === "PERCENTAGE") {
    if (discountValue == null || discountValue < 0 || discountValue > 100) return null;
    return Math.round(normalTotal * (1 - discountValue / 100));
  }
  // CUSTOM_PRICE
  if (finalPriceInput == null || finalPriceInput < 0) return null;
  return finalPriceInput;
}

export async function POST(req: NextRequest, { params }: { params: { id: string; ticketTypeId: string; phaseId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  const phase = await prisma.ticketPhase.findUnique({ where: { id: params.phaseId }, include: { ticketType: true } });
  if (!phase || phase.ticketTypeId !== params.ticketTypeId || phase.ticketType.campaignId !== params.id) {
    return NextResponse.json({ error: "Phase not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const personCount = Number(body.personCount);
  const discountType = typeof body.discountType === "string" ? body.discountType : "";
  const discountValue = body.discountValue != null && body.discountValue !== "" ? Number(body.discountValue) : null;
  const finalPriceInput = body.finalPrice != null && body.finalPrice !== "" ? Number(body.finalPrice) : null;
  const maxPerOrder = body.maxPerOrder != null && body.maxPerOrder !== "" ? Number(body.maxPerOrder) : null;

  if (name.length < 1) return NextResponse.json({ error: "Package name is required." }, { status: 400 });
  // GO-16/GO-18: personCount, discountValue, finalPrice and maxPerOrder are
  // integer columns (rupees / counts). A fractional value passed Number.isFinite
  // and then failed at the integer column as an unhandled 500 — require whole
  // numbers here.
  if (!Number.isInteger(personCount) || personCount < 1) return NextResponse.json({ error: "Enter how many tickets this package includes." }, { status: 400 });
  if (discountValue != null && !Number.isInteger(discountValue)) {
    return NextResponse.json({ error: "Discount value must be a whole number." }, { status: 400 });
  }
  if (finalPriceInput != null && !Number.isInteger(finalPriceInput)) {
    return NextResponse.json({ error: "Final price must be a whole number." }, { status: 400 });
  }
  if (maxPerOrder != null && (!Number.isInteger(maxPerOrder) || maxPerOrder < 1)) {
    return NextResponse.json({ error: "Enter a valid maximum tickets per order, or leave it blank." }, { status: 400 });
  }
  if (!DISCOUNT_TYPES.includes(discountType as (typeof DISCOUNT_TYPES)[number])) {
    return NextResponse.json({ error: "Choose a discount type." }, { status: 400 });
  }

  const finalPrice = resolveFinalPrice(discountType, discountValue, finalPriceInput, phase.price, personCount);
  if (finalPrice == null) {
    return NextResponse.json({ error: "Enter a valid discount amount/percentage or final price for the selected discount type." }, { status: 400 });
  }

  const groupPackage = await prisma.groupTicketPackage.create({
    data: {
      ticketPhaseId: params.phaseId,
      name,
      personCount,
      discountType,
      discountValue: discountType === "CUSTOM_PRICE" ? null : discountValue,
      finalPrice,
      maxPerOrder,
    },
  });

  await writeAuditLog({
    actor: auth.actor,
    action: "GROUP_PACKAGE_CREATED",
    entityType: "GroupTicketPackage",
    entityId: groupPackage.id,
    campaignId: params.id,
    after: { name: groupPackage.name, personCount: groupPackage.personCount, discountType: groupPackage.discountType, finalPrice: groupPackage.finalPrice },
  });

  return NextResponse.json({ groupPackage }, { status: 201 });
}
