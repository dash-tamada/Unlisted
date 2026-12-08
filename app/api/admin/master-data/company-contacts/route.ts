import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { parsePagination, buildCompanyContactsWhere } from "@/lib/master-data";

/**
 * Super Admin "Master Data" -> Company Data — the general contact list
 * imported with no specific event attached (CompanyContact).
 *
 * These rows were previously written by the import route with no way at all
 * to read them back: nothing in the app queried this table, so an import
 * succeeded and the contacts were invisible. This route, its export sibling
 * and the Company Data tab are that missing half.
 */
export async function GET(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const where = buildCompanyContactsWhere(searchParams);
  const { page, pageSize, skip, take } = parsePagination(searchParams);

  const [contacts, total, eventNames] = await Promise.all([
    prisma.companyContact.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.companyContact.count({ where }),
    // Powers the "event" filter. These are free text typed into the
    // spreadsheet, not real Campaign rows, so the options come from the
    // data itself.
    prisma.companyContact.findMany({
      where: { eventName: { not: null } },
      distinct: ["eventName"],
      select: { eventName: true },
      orderBy: { eventName: "asc" },
      take: 200,
    }),
  ]);

  return NextResponse.json({
    contacts: contacts.map((c) => ({
      id: c.id,
      fullName: c.fullName,
      mobile: c.mobile,
      age: c.age,
      gender: c.gender,
      eventName: c.eventName,
      notes: c.notes,
      sourceName: c.sourceName,
      importedBy: c.importedByName || "Unknown",
      createdAt: c.createdAt,
    })),
    eventNames: eventNames.map((e) => e.eventName).filter((n): n is string => !!n),
    total,
    page,
    pageSize,
  });
}
