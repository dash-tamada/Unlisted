import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { CAPABILITIES, authorizeCampaignAction } from "@/lib/permissions";

/** Paginated read side of lib/audit.ts's audit trail (spec section 21),
 *  scoped to one campaign via AuditLog.campaignId — matches every write
 *  site's own campaign-scoped logging (see the ticket phase/gate/staff/
 *  tracking-link routes). Gated behind VIEW_ANALYTICS, the same oversight-
 *  level capability the Analytics tab uses, since this is the same kind of
 *  "look, don't touch" reporting surface. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.VIEW_ANALYTICS);
  if ("error" in auth) return auth.error;

  try {
    const page = Math.max(1, Math.trunc(Number(req.nextUrl.searchParams.get("page")) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(req.nextUrl.searchParams.get("pageSize")) || 25)));

    const [total, entries] = await Promise.all([
      prisma.auditLog.count({ where: { campaignId: params.id } }),
      prisma.auditLog.findMany({
        where: { campaignId: params.id },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({ entries, total, page, pageSize });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load audit log.");
  }
}
