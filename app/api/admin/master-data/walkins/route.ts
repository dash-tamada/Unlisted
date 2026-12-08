import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import {
  buildWalkInsWhere,
  campaignSourceSelect,
  deriveEventSource,
  eventSourceLabel,
  parsePagination,
} from "@/lib/master-data";

/**
 * Super Admin "Master Data" -> Walk-ins — every offline/walk-in-desk entry
 * across every event, Super-Admin-owned and Event-Partner-owned alike.
 * Same requirePlatformAdminSession() guard as the other three Master Data
 * tabs.
 *
 * Unlike Bookings/Competitions, "Created By" here is a real, non-spoofable
 * person: `collectedByName`, the staff member who checked the guest in at
 * the desk (collectedByStaffId set), or a "Bulk Import (<admin>)" label
 * for historical rows digitized through this tab's own upload feature
 * (collectedByStaffId left null — see app/api/admin/master-data/walkins/
 * import/route.ts). `totalImported` below counts exactly that: rows with
 * no collectedByStaffId, since the live desk route always sets one.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildWalkInsWhere(searchParams);
  const { page, pageSize, skip, take } = parsePagination(searchParams);

  const [walkIns, total, totalImported] = await Promise.all([
    prisma.walkIn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { campaign: { select: campaignSourceSelect() } },
    }),
    prisma.walkIn.count({ where }),
    prisma.walkIn.count({ where: { ...where, collectedByStaffId: null } }),
  ]);

  return NextResponse.json({
    walkIns: walkIns.map((w) => {
      const source = deriveEventSource(w.campaign);
      return {
        id: w.id,
        eventId: w.campaign.id,
        eventName: w.campaign.name,
        eventCode: w.campaign.code,
        eventSource: source,
        eventSourceLabel: eventSourceLabel(source),
        fullName: w.fullName,
        mobile: w.mobile,
        notes: w.notes,
        createdBy: w.collectedByName || "Unknown",
        isBulkImported: w.collectedByStaffId === null,
        createdAt: w.createdAt,
      };
    }),
    total,
    totalImported,
    page,
    pageSize,
  });
}
