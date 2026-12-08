import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { parseCouponBody, validTicketPhaseIds, validTicketTypeIds } from "@/lib/coupon-admin";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; couponId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const coupon = await prisma.coupon.findUnique({ where: { id: params.couponId } });
    if (!coupon || coupon.campaignId !== params.id) return NextResponse.json({ error: "Coupon not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const parsed = parseCouponBody(body, { partial: true });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    if (parsed.data.code && parsed.data.code !== coupon.code) {
      const clash = await prisma.coupon.findUnique({
        where: { campaignId_code: { campaignId: params.id, code: String(parsed.data.code) } },
        select: { id: true },
      });
      if (clash) return NextResponse.json({ error: "A coupon with that code already exists for this event." }, { status: 409 });
    }

    // Lowering the total limit below what's already been committed is
    // rejected rather than clamped. Silently accepting it would leave
    // redeemedCount above the limit — a state that reads as "over-redeemed"
    // in every report and can't be explained by anything that actually
    // happened. Deactivating the coupon is the correct way to stop further
    // use immediately.
    if (parsed.data.totalRedemptionLimit != null) {
      const newLimit = Number(parsed.data.totalRedemptionLimit);
      if (newLimit < coupon.redeemedCount) {
        return NextResponse.json(
          { error: `This coupon has already been used ${coupon.redeemedCount} times — the limit can't be set below that. Deactivate it instead to stop further use.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Restriction lists are replaced wholesale, not merged, so unchecking a
      // ticket type in the UI actually removes it. Only touched when the
      // client sent the field at all — a PATCH that omits it leaves the
      // existing restrictions alone.
      if (parsed.ticketTypeIds !== undefined) {
        const typeIds = await validTicketTypeIds(params.id, parsed.ticketTypeIds);
        await tx.couponTicketType.deleteMany({ where: { couponId: coupon.id } });
        if (typeIds.length) {
          await tx.couponTicketType.createMany({ data: typeIds.map((ticketTypeId) => ({ couponId: coupon.id, ticketTypeId })) });
        }
      }
      if (parsed.ticketPhaseIds !== undefined) {
        const phaseIds = await validTicketPhaseIds(params.id, parsed.ticketPhaseIds);
        await tx.couponTicketPhase.deleteMany({ where: { couponId: coupon.id } });
        if (phaseIds.length) {
          await tx.couponTicketPhase.createMany({ data: phaseIds.map((ticketPhaseId) => ({ couponId: coupon.id, ticketPhaseId })) });
        }
      }
      // A partial parse — every field is optional, which is exactly what an
      // update wants, so no cast is needed here.
      return tx.coupon.update({ where: { id: coupon.id }, data: parsed.data });
    });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of Object.keys(parsed.data)) {
      const beforeVal = (coupon as unknown as Record<string, unknown>)[key];
      const afterVal = (updated as unknown as Record<string, unknown>)[key];
      if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
        before[key] = beforeVal;
        after[key] = afterVal;
      }
    }
    if (Object.keys(after).length > 0) {
      await writeAuditLog({
        actor: auth.actor,
        action: "COUPON_UPDATED",
        entityType: "Coupon",
        entityId: coupon.id,
        campaignId: params.id,
        before,
        after,
      });
    }

    return NextResponse.json({ coupon: updated });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update the coupon.");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; couponId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const coupon = await prisma.coupon.findUnique({
      where: { id: params.couponId },
      include: { _count: { select: { redemptions: true } } },
    });
    if (!coupon || coupon.campaignId !== params.id) return NextResponse.json({ error: "Coupon not found" }, { status: 404 });

    // A coupon with any redemption history is never hard-deleted. Those rows
    // are the audit trail for money that was discounted off real orders, and
    // deleting the coupon would cascade them away — taking the answer to
    // "why was this order ₹200 cheaper" with it. Same soft-delete reasoning
    // as Gate.active elsewhere in this schema.
    if (coupon._count.redemptions > 0) {
      return NextResponse.json(
        { error: "This coupon has redemption history — deactivate it instead of deleting, so the record of who used it is kept." },
        { status: 409 }
      );
    }

    await prisma.coupon.delete({ where: { id: coupon.id } });

    await writeAuditLog({
      actor: auth.actor,
      action: "COUPON_DELETED",
      entityType: "Coupon",
      entityId: coupon.id,
      campaignId: params.id,
      before: { code: coupon.code },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return prismaErrorResponse(err, "Could not delete the coupon.");
  }
}
