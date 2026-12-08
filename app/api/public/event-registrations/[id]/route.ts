import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePassConfig } from "@/lib/event-pass";

// Polled by the success/ticket page — reachable with just the
// registration's cuid (which the participant only ever sees on their own
// success page URL). uniqueCode is only ever included once the
// registration is APPROVED or CHECKED_IN — see the qrcode route for the
// same gate. Campaign fields are included so the ticket UI can render the
// event's own image/date/venue/price without a second request.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  // R2-14: accepts either the legacy primary-key id or the publicToken.
  const registration = await prisma.eventRegistration.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
    include: { campaign: true },
  });
  if (!registration) return NextResponse.json({ error: "Registration not found" }, { status: 404 });

  const disclose = registration.status === "APPROVED" || registration.status === "CHECKED_IN";

  return NextResponse.json({
    status: registration.status,
    fullName: registration.fullName,
    uniqueCode: disclose ? registration.uniqueCode : null,
    checkedInAt: registration.checkedInAt,
    campaign: {
      name: registration.campaign.name,
      code: registration.campaign.code,
      organizerName: registration.campaign.organizerName,
      imageUrl: registration.campaign.eventDetailBannerUrl || registration.campaign.eventBannerUrl,
      venue: registration.campaign.venue,
      startDate: registration.campaign.startDate,
      endDate: registration.campaign.endDate,
      isPaid: registration.campaign.isPaid,
      priceAmount: registration.campaign.priceAmount,
      // Premium Pass configuration (presentation-only) — the success page
      // renders the designed pass instead of the plain ticket stub when this
      // is enabled. See lib/event-pass.ts / components/public/EventPass.tsx.
      pass: resolvePassConfig(registration.campaign),
    },
  });
}
