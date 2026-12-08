import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

/** Spec section 26 "Regenerate Display Session/QR if necessary" —
 *  implemented as creating a brand-new WheelDisplaySession row and letting
 *  the old id die, rather than rotating a token on the same row. This
 *  matches the "unguessable cuid is the whole access control" convention
 *  already used for ticket/order links elsewhere in this app (see
 *  app/api/public/orders/[id]/route.ts's own comment) — a fresh id IS a
 *  fresh secret, so there's no separate token-rotation mechanism to build.
 *  The old session is simply deleted; anyone still holding its QR/link
 *  gets a 404 from the connect/state/qrcode routes above. */
export async function POST(req: NextRequest, { params }: { params: { id: string; sessionId: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const old = await prisma.wheelDisplaySession.findUnique({ where: { id: params.sessionId } });
  if (!old || old.campaignId !== params.id) {
    return NextResponse.json({ error: "Display screen not found." }, { status: 404 });
  }

  const [, fresh] = await prisma.$transaction([
    prisma.wheelDisplaySession.delete({ where: { id: old.id } }),
    prisma.wheelDisplaySession.create({ data: { campaignId: params.id, label: old.label } }),
  ]);

  await writeAuditLog({
    actor: auth.actor,
    action: "WHEEL_DISPLAY_SESSION_REGENERATED",
    entityType: "WheelDisplaySession",
    entityId: fresh.id,
    campaignId: params.id,
    before: { previousSessionId: old.id },
    after: { newSessionId: fresh.id },
  });

  return NextResponse.json({ session: fresh });
}
