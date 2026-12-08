import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";

/**
 * The signed-in customer's own profile — the only place a customer can
 * edit their own record. Everything here is scoped to the session's
 * customer id; there is no id in the URL or body, so one customer can
 * never address another's row.
 *
 * The mobile number is deliberately absent from the update schema. It is
 * the verified identity this whole session hangs off (see
 * lib/customer-auth.ts), and letting it be edited here would let someone
 * move their account onto a number they never proved they control.
 */

const profileUpdateSchema = z.object({
  name: z.string().trim().max(80).optional(),
  // Empty string is meaningful — it's how the form clears a field.
  email: z.union([z.string().trim().email("Enter a valid email address."), z.literal("")]).optional(),
  photoUrl: z.union([z.string().trim().url(), z.literal("")]).optional(),
});

function serialize(customer: {
  id: string;
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  mobile: string | null;
}) {
  return {
    name: customer.name,
    email: customer.email,
    photoUrl: customer.photoUrl,
    // Country code stripped for display, same as /api/public/auth/me. Null
    // for an email+password account with no phone.
    mobile: customer.mobile ? customer.mobile.replace(/^\+91/, "") : null,
    // Blob client uploads let the BROWSER choose the pathname, and the
    // token route will only sign one under this exact prefix (that check is
    // the whole thing stopping one customer writing into another's folder).
    // The browser can't derive it — the session id lives in an httpOnly
    // cookie it can't read — so it's handed over here rather than having
    // the page guess.
    photoUploadPrefix: `customers/${customer.id}/`,
  };
}

export async function GET(req: NextRequest) {
  const session = await getCustomerSession(req);
  if (!session) return NextResponse.json({ error: "Sign in to view your profile." }, { status: 401 });

  const customer = await prisma.customer.findUnique({
    where: { id: session.id },
    select: { id: true, name: true, email: true, photoUrl: true, mobile: true },
  });
  if (!customer) return NextResponse.json({ error: "Account not found." }, { status: 404 });

  return NextResponse.json({ profile: serialize(customer) });
}

export async function PATCH(req: NextRequest) {
  const session = await getCustomerSession(req);
  if (!session) return NextResponse.json({ error: "Sign in to update your profile." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  // Only fields actually present in the request are touched, and a blank
  // string clears the column rather than storing "". Partial updates matter
  // because the photo saves on its own the moment it finishes uploading,
  // separately from the name/email form.
  const data: { name?: string | null; email?: string | null; photoUrl?: string | null } = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name || null;
  if (parsed.data.email !== undefined) data.email = parsed.data.email || null;
  if (parsed.data.photoUrl !== undefined) data.photoUrl = parsed.data.photoUrl || null;

  const customer = await prisma.customer.update({
    where: { id: session.id },
    data,
    select: { id: true, name: true, email: true, photoUrl: true, mobile: true },
  });

  return NextResponse.json({ profile: serialize(customer) });
}
