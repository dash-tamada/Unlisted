import { prisma } from "./prisma";
import { generateQrPngBuffer } from "./qrcode";
import { sendRegistrationApprovedEmail } from "./brevo";

/**
 * Shared approve/reject logic for both the admin panel (Registrations tab)
 * and the staff registrations page. Registrations are now auto-approved on
 * creation (see the register route) — there's no approval queue anymore —
 * but admins/staff can still REJECT an already-APPROVED registration at any
 * time to revoke a ticket (e.g. fraud/spam), and APPROVE remains available
 * for the rare PENDING edge case. `approvedByName` is a snapshot ("Admin" or
 * the staff member's name) so it survives the staff account being removed
 * later.
 */
export async function decideRegistration(
  registrationId: string,
  campaignId: string,
  action: "APPROVE" | "REJECT",
  decidedBy: { staffId?: string; name: string }
): Promise<{ ok: true } | { ok: false; error: string; statusCode: number }> {
  const registration = await prisma.eventRegistration.findUnique({ where: { id: registrationId } });
  if (!registration || registration.campaignId !== campaignId) {
    return { ok: false, error: "Registration not found for this campaign.", statusCode: 404 };
  }

  if (action === "REJECT") {
    if (registration.status !== "PENDING" && registration.status !== "APPROVED") {
      return { ok: false, error: `This registration is already ${registration.status.toLowerCase()}.`, statusCode: 409 };
    }
    await prisma.eventRegistration.update({
      where: { id: registrationId },
      data: { status: "REJECTED" },
    });
    return { ok: true };
  }

  if (registration.status !== "PENDING") {
    return { ok: false, error: `This registration is already ${registration.status.toLowerCase()}.`, statusCode: 409 };
  }

  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });

  await prisma.eventRegistration.update({
    where: { id: registrationId },
    data: {
      status: "APPROVED",
      approvedAt: new Date(),
      approvedByStaffId: decidedBy.staffId ?? null,
      approvedByName: decidedBy.name,
    },
  });

  // Best-effort — the registration is approved regardless of whether the
  // email actually sends (e.g. Brevo not configured yet in dev). The
  // participant's success page polls status directly and shows the QR
  // in-app either way, so a failed send here doesn't strand anyone.
  if (registration.corporateEmail && campaign) {
    try {
      const qrPngBuffer = await generateQrPngBuffer(registration.uniqueCode);
      await sendRegistrationApprovedEmail({
        toEmail: registration.corporateEmail,
        fullName: registration.fullName,
        campaignName: campaign.name,
        campaignCode: campaign.code,
        organizerName: campaign.organizerName,
        imageUrl: campaign.eventDetailBannerUrl || campaign.eventBannerUrl,
        venue: campaign.venue,
        startDate: campaign.startDate,
        isPaid: campaign.isPaid,
        priceAmount: campaign.priceAmount,
        uniqueCode: registration.uniqueCode,
        qrPngBuffer,
      });
    } catch (err) {
      console.error("[registration approval] Failed to send ticket email", err);
    }
  }

  return { ok: true };
}
