import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { parseRegistrationImportWorkbook, buildRegistrationSampleTemplateBuffer } from "@/lib/registration-import";
import { toResponseBody } from "@/lib/binary-response";
import { generateUniqueEventCode } from "@/lib/event-code";
import { sendPinnacleRegistrationInvite } from "@/lib/pinnacle-whatsapp";
import { eventPassImagePublicUrl } from "@/lib/slug";
import { formatEventDateIST } from "@/lib/ist-time";

// Sends can be slow (one WhatsApp per new guest) — give the function room.
export const maxDuration = 60;

const SEND_CONCURRENCY = 5;

/**
 * Bulk-registers a guest list (Excel/CSV: Name, Contact Number, Number of
 * Guests) for a REGISTRATION event, from the admin side, and sends each new
 * registrant their Visitor Pass on WhatsApp — for events where the organiser
 * already has the contacts and wants to register people themselves instead
 * of each person self-serving through the public form.
 *
 * Additive and idempotent: a number already registered for this event is
 * skipped (never duplicated or re-messaged), so re-uploading a corrected
 * sheet only adds the new rows.
 */
/** Downloads the sample import template (Name | Contact Number | Number of
 *  Guests) so the admin fills the right columns. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;
  const buffer = buildRegistrationSampleTemplateBuffer();
  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="registration-import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_EVENTS);
  if ("error" in auth) return auth.error;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  const lowerName = file.name.toLowerCase();
  if (![".xlsx", ".csv", ".xls"].some((ext) => lowerName.endsWith(ext))) {
    return NextResponse.json({ error: "File must be .xlsx or .csv" }, { status: 400 });
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id } });
  if (!campaign) return NextResponse.json({ error: "That event no longer exists." }, { status: 404 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = parseRegistrationImportWorkbook(buffer);
  if (!result.success) {
    return NextResponse.json({ error: "Validation failed", details: result.errors }, { status: 422 });
  }

  // Create the registrations (skipping anyone already registered), collecting
  // the freshly-created ones so we can message just them.
  const created: { toE164: string; name: string; passToken: string }[] = [];
  let skipped = 0;
  for (const row of result.rows) {
    try {
      const registration = await prisma.eventRegistration.create({
        data: {
          campaignId: campaign.id,
          fullName: row.fullName,
          mobile: row.mobile,
          attendeeCount: row.guests,
          uniqueCode: await generateUniqueEventCode(),
          status: "APPROVED",
          approvedAt: new Date(),
          approvedByName: "Bulk Import",
        },
      });
      created.push({ toE164: row.mobile, name: registration.fullName, passToken: registration.publicToken });
    } catch (err) {
      // P2002 = already registered for this event (campaignId+mobile unique).
      if ((err as { code?: string })?.code === "P2002") skipped++;
      else throw err;
    }
  }

  // WhatsApp pass to each new registrant — bounded concurrency, best-effort.
  const locationName = campaign.venue || campaign.city || "See event page";
  const dateLabel = campaign.startDate ? formatEventDateIST(campaign.startDate, "d MMMM yyyy, h:mm a") : "To be announced";
  // 5th body var (Directions) is a maps link so guests navigate in one tap.
  // Deliberately NOT campaign.venueLink here: when that's a shortened
  // share.google-style link, WhatsApp renders a big rich link-preview card
  // (its own thumbnail + title) for it, which sits close enough to the pass
  // header image that it's easy to tap the preview card thinking you're
  // tapping the pass — confirmed against a real send. A plain
  // maps.google.com search URL (built from the venue name, no shortener)
  // does not get a rich preview card from WhatsApp, just an underlined link,
  // so the pass image and the Directions link stay two clearly separate tap
  // targets.
  const directions =
    campaign.venue || campaign.city
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campaign.venue || campaign.city || "")}`
      : process.env.NEXT_PUBLIC_BASE_URL || "";

  let sent = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < created.length) {
      const c = created[cursor++];
      const passImageUrl = eventPassImagePublicUrl(c.passToken);
      try {
        await sendPinnacleRegistrationInvite({
          toE164: c.toE164,
          name: c.name,
          eventName: campaign!.name,
          dateLabel,
          location: locationName,
          directions,
          passImageUrl,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error("[registrations/import] pass send failed", c.toE164, err instanceof Error ? err.message : err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, created.length) || 1 }, worker));

  return NextResponse.json({
    success: true,
    created: created.length,
    skipped,
    sent,
    failed,
  });
}
