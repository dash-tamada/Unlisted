import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { getOrCreateGstSettings } from "@/lib/gst-settings";
import { isValidGstinFormat } from "@/lib/gst";

/**
 * The invoicing entity's GST identity — GSTIN, registered legal name, and the
 * single invoice number series.
 *
 * Deliberately NOT rates. How much tax to charge varies by event (a concert,
 * a workshop and a food festival can sit in different slabs) and is set on
 * each event's GST tab. What lives here is only what's true of the company:
 * who is issuing the invoice, and under what numbering.
 *
 * Gated on requirePlatformAdminSession() (platform Super Admin), not the
 * campaign-scoped capability system: an Event Partner who can manage their
 * own event's pricing has no business editing the GSTIN those invoices are
 * issued under.
 */

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const settings = await getOrCreateGstSettings();
    // Surfaced so the UI can warn before the GSTIN is changed on a platform
    // that has already issued invoices. Existing orders keep their snapshotted
    // GSTIN regardless — Order stores its own copy precisely so a settings
    // change can never rewrite history.
    const invoicedOrderCount = await prisma.order.count({ where: { invoiceNumber: { not: null } } });
    return NextResponse.json({ settings, invoicedOrderCount });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load GST settings.");
  }
}

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const before = await getOrCreateGstSettings();
    const body = await req.json().catch(() => ({}));
    const data: Record<string, unknown> = {};

    if (typeof body.gstEnabled === "boolean") data.gstEnabled = body.gstEnabled;

    if (body.gstin !== undefined) {
      const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "";
      if (gstin && !isValidGstinFormat(gstin)) {
        return NextResponse.json(
          { error: "That doesn't look like a valid GSTIN (expected 15 characters, e.g. 36AABCT1332L1ZN)." },
          { status: 400 }
        );
      }
      data.gstin = gstin || null;
    }

    if (body.gstLegalName !== undefined) {
      const name = typeof body.gstLegalName === "string" ? body.gstLegalName.trim() : "";
      data.gstLegalName = name || null;
    }

    if (body.invoicePrefix !== undefined) {
      const prefix = typeof body.invoicePrefix === "string" ? body.invoicePrefix.trim() : "";
      data.invoicePrefix = prefix || null;
    }

    // invoiceSequence is deliberately NOT settable. The series must be unique
    // and unbroken; rewinding it would reissue numbers already printed on
    // customers' invoices, which is precisely what GST rules forbid. It is
    // only ever advanced, by issueInvoiceNumber() at payment time.

    // Enabling GST without a GSTIN would produce invoices and a return with
    // no supplier on them — caught here rather than at export time, when the
    // sales have already happened and can't be re-invoiced.
    const willBeEnabled = (data.gstEnabled ?? before.gstEnabled) as boolean;
    const willHaveGstin = data.gstin !== undefined ? data.gstin : before.gstin;
    if (willBeEnabled && !willHaveGstin) {
      return NextResponse.json({ error: "Add your GSTIN before enabling GST — it's required on every tax invoice." }, { status: 400 });
    }

    const settings = await prisma.siteSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", ...data },
      update: data,
      select: { gstEnabled: true, gstin: true, gstLegalName: true, invoicePrefix: true, invoiceSequence: true },
    });

    return NextResponse.json({ settings });
  } catch (err) {
    return prismaErrorResponse(err, "Could not update GST settings.");
  }
}
