import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCapability, broadcastOrganizationScope, CAPABILITIES } from "@/lib/permissions";

/** One broadcast's full detail — recipient-by-recipient status, for the
 *  "exactly who did this reach" view the spec's contact-list framing calls
 *  for (see WhatsAppBroadcastRecipient's own comment for why this feature
 *  keeps per-recipient rows unlike the Custom Message / Feedback Invite
 *  logs). Scoped the same way the list route is: an org-scoped actor can
 *  only open a broadcast that belongs to their own organization. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const broadcast = await prisma.whatsAppBroadcast.findUnique({
    where: { id: params.id },
    include: {
      promotedCampaign: { select: { id: true, name: true, code: true } },
      recipients: { orderBy: { name: "asc" } },
    },
  });
  if (!broadcast) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const scope = broadcastOrganizationScope(auth.actor);
  if (scope.restricted && broadcast.organizationId !== scope.organizationId) {
    return NextResponse.json({ error: "You don't have access to that campaign." }, { status: 403 });
  }

  return NextResponse.json({ broadcast });
}
