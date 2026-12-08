import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { normalizeImportedMobile } from "@/lib/validators";
import { getCustomerActivityDetail } from "@/lib/customer-master";

/**
 * One Customer Master customer's full, un-aggregated activity — every
 * booking/ticket, competition entry, walk-in, and Company Data row for this
 * mobile, with no event/date filter applied (see the doc comment on
 * getCustomerActivityDetail in lib/customer-master.ts for why). Backs the
 * Activity popup opened by clicking a Customer Master row's Activity cell.
 * The route param is the mobile number as it appears in the URL (may be
 * URL-encoded, e.g. "+91..." -> "%2B91..." — Next.js decodes it before this
 * handler sees it), normalized the same way every other mobile input in this
 * codebase is (lib/validators.ts#normalizeImportedMobile) before querying.
 */
export async function GET(req: NextRequest, { params }: { params: { mobile: string } }) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const check = normalizeImportedMobile(params.mobile);
  if (!check.valid) return NextResponse.json({ error: "Invalid mobile number." }, { status: 400 });

  try {
    const detail = await getCustomerActivityDetail(check.value);
    if (!detail) return NextResponse.json({ error: "No activity found for this customer." }, { status: 404 });
    return NextResponse.json({ customer: detail });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load this customer's activity.");
  }
}
