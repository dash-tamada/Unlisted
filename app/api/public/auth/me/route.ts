import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";

export async function GET(req: NextRequest) {
  const customer = await getCustomerSession(req);
  if (!customer) {
    return NextResponse.json({ signedIn: false });
  }
  // Strip the country code before handing the number to the client — the
  // header only ever shows the last 2 digits, but no reason to ship the
  // full number either. Null for an email+password account with no phone.
  const mobile = customer.mobile ? customer.mobile.replace(/^\+91/, "") : null;
  // A customer's mobile number can also be registered as Staff — checked
  // fresh (not from a cookie) so the "Staff Portal" link in the header
  // shows correctly even if their staff_session cookie has expired or was
  // never issued yet; clicking it re-establishes it via the bridge route.
  // Email-only accounts have no mobile, so they can never be staff.
  const staff = customer.mobile
    ? await prisma.staffUser.findUnique({ where: { mobile: customer.mobile } })
    : null;
  return NextResponse.json({
    signedIn: true,
    mobile,
    name: customer.name || null,
    email: customer.email || null,
    // Drives the header avatar — null falls back to the generic person icon.
    photoUrl: customer.photoUrl,
    isAdmin: customer.isAdmin,
    isStaff: !!staff,
    // The header needs the role, not just "is staff at all": an ADMIN /
    // EVENT_PARTNER / PARTNER_ADMIN belongs in the admin panel, and
    // labelling their menu entry "Staff Portal" both mislabels it and (as
    // it did) sent them to the wrong place.
    staffRole: staff?.role ?? null,
  });
}
