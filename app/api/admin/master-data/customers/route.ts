import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { parseDateRange, parseEventSourceFilter, parsePagination, parseSearchQuery } from "@/lib/master-data";
import { buildCustomerMasterRows, filterAndSortCustomerMasterRows, getDistinctCompanyDataSourceNames } from "@/lib/customer-master";
import { prismaErrorResponse } from "@/lib/prisma-error";

/**
 * Super Admin "Master Data" -> Customer Master — one deduplicated row per
 * phone number, unifying Bookings, Competitions, and Walk-ins (see
 * lib/customer-master.ts for how the grouping works and its stated scaling
 * limitation). Same requirePlatformAdminSession() guard as the other three
 * Master Data tabs.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const eventSource = parseEventSourceFilter(searchParams.get("eventSource"));
  const organizationId = searchParams.get("organizationId");
  const campaignId = searchParams.get("campaignId");
  const dateRange = parseDateRange(searchParams);
  const q = parseSearchQuery(searchParams);
  const sort = searchParams.get("sort") === "active" ? "active" : "recent";
  const sourceName = searchParams.get("sourceName");
  const { page, pageSize, skip, take } = parsePagination(searchParams);

  let allRows;
  let sourceNames: string[];
  try {
    [allRows, sourceNames] = await Promise.all([
      buildCustomerMasterRows({ eventSource, organizationId, campaignId, dateRange, sourceName }),
      getDistinctCompanyDataSourceNames(),
    ]);
  } catch (err) {
    // Every other Master Data route already routes failures through here —
    // this one didn't, so any error arrived as an unparseable 500 page and
    // the tab could only say "HTTP 500".
    return prismaErrorResponse(err, "Could not load customers.");
  }
  const rows = filterAndSortCustomerMasterRows(allRows, { q, sort });

  const totalBookings = rows.reduce((sum, r) => sum + r.bookingsCount, 0);
  const totalCompetitions = rows.reduce((sum, r) => sum + r.competitionsCount, 0);
  const totalWalkIns = rows.reduce((sum, r) => sum + r.walkInsCount, 0);

  return NextResponse.json({
    customers: rows.slice(skip, skip + take),
    total: rows.length,
    totalBookings,
    totalCompetitions,
    totalWalkIns,
    // Every distinct Source Name on record, for the "Every Source Name"
    // filter dropdown — not scoped to the current filters, same as how the
    // event dropdown itself lists every event rather than only ones with
    // activity under the current filter.
    sourceNames,
    page,
    pageSize,
  });
}
