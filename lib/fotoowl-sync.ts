import { randomUUID, randomInt } from "crypto";
import { prisma } from "./prisma";
import { generateUniqueCampaignCode } from "./slug";
import { formatEventDateIST } from "./ist-time";
import { createFotoowlGallery, fotoowlConfigured, FotoOwlError, getFotoowlGallery, listFotoowlGalleries } from "./fotoowl";

const recoveryMessage = "Gallery creation was not confirmed. Run Sync now to recover its connection, or choose the existing gallery in Photos. A second gallery will not be created automatically.";

async function creationKey(campaignId: string, name: string, date: string) {
  const existing = await prisma.fotoowlCreationKey.findUnique({ where: { campaignId } });
  if (existing) return existing;
  // The live API accepts only 4/6-digit keys, despite its string examples.
  // Persist a unique six-digit key BEFORE sending a create request.
  for (let attempt = 0; attempt < 5; attempt++) {
    try { return await prisma.fotoowlCreationKey.create({ data: { campaignId, shareKey: String(randomInt(100000, 1000000)), expectedName: name, expectedDate: date } }); }
    catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
      const concurrent = await prisma.fotoowlCreationKey.findUnique({ where: { campaignId } });
      if (concurrent) return concurrent;
    }
  }
  throw new FotoOwlError(503, "Could not reserve a gallery connection. Try again later.");
}

function galleryDate(value?: string | null) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : null;
}

// Also used by manual linking. Keep a record of previous gallery IDs so
// disconnecting/replacing a gallery cannot make the importer recreate it.
export async function connectFotoowlGallery(campaignId: string, eventId: number | null) {
  return prisma.$transaction(async tx => {
    const campaign = await tx.campaign.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new FotoOwlError(404, "Event not found.");
    if (campaign.fotoowlSyncStatus === "CREATING" && campaign.fotoowlSyncStartedAt && Date.now() - campaign.fotoowlSyncStartedAt.getTime() < 10 * 60_000) {
      throw new FotoOwlError(409, "A gallery is being created. Refresh its status shortly.");
    }
    for (const id of new Set([campaign.fotoowlEventId, eventId].filter((id): id is number => typeof id === "number"))) {
      const record = await tx.fotoowlSyncedGallery.upsert({ where: { eventId: id }, create: { eventId: id, campaignId }, update: {} });
      if (record.campaignId !== campaignId) throw new FotoOwlError(409, "This gallery is already assigned to another event.");
    }
    const changed = await tx.campaign.updateMany({ where: { id: campaignId, fotoowlEventId: campaign.fotoowlEventId, fotoowlSyncStatus: campaign.fotoowlSyncStatus },
      data: { fotoowlEventId: eventId, fotoowlSyncStatus: eventId ? "LINKED" : "NONE", fotoowlSyncError: null, fotoowlSyncStartedAt: null } });
    if (!changed.count) throw new FotoOwlError(409, "The gallery connection changed. Refresh and try again.");
    if (campaign.fotoowlEventId !== eventId) await tx.faceMatch.deleteMany({ where: { campaignId } });
  });
}

// Durable compare-and-swap claim: concurrent saves/cron runs cannot create
// multiple galleries. Ambiguous network failures stay in REVIEW, not a retry
// loop. The stable provider share key lets inbound sync recover a lost reply.
export async function ensureFotoowlGallery(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.fotoowlEventId || campaign.fotoowlSyncStatus !== "QUEUED" || campaign.deletedAt || campaign.cancelledAt || campaign.standaloneActivity) return;
  if (!campaign.startDate || !fotoowlConfigured()) return;
  const startedAt = new Date();
  const claim = await prisma.campaign.updateMany({ where: { id: campaignId, fotoowlEventId: null, fotoowlSyncStatus: "QUEUED", deletedAt: null, cancelledAt: null },
    data: { fotoowlSyncStatus: "CREATING", fotoowlSyncStartedAt: startedAt, fotoowlSyncError: null } });
  if (!claim.count) return;
  try {
    const date = formatEventDateIST(campaign.startDate, "yyyy-MM-dd");
    const key = await creationKey(campaign.id, campaign.name, date);
    const eventId = await createFotoowlGallery({ name: campaign.name, date: formatEventDateIST(campaign.startDate, "yyyy-MM-dd"),
      endDate: campaign.endDate ? formatEventDateIST(campaign.endDate, "yyyy-MM-dd") : undefined,
      description: campaign.eventDescription || undefined, location: [campaign.venue, campaign.city].filter(Boolean).join(", ") || undefined,
      shareKey: key.shareKey });
    await prisma.$transaction(async tx => {
      const current = await tx.campaign.findUnique({ where: { id: campaignId } });
      if (current?.fotoowlEventId === eventId) return;
      const updated = await tx.campaign.updateMany({ where: { id: campaignId, fotoowlEventId: null, fotoowlSyncStatus: "CREATING", fotoowlSyncStartedAt: startedAt },
        data: { fotoowlEventId: eventId, fotoowlSyncStatus: "LINKED", fotoowlSyncError: null, fotoowlSyncStartedAt: null } });
      if (!updated.count) throw new FotoOwlError(409, "The event changed while its gallery was being created.");
      const record = await tx.fotoowlSyncedGallery.upsert({ where: { eventId }, create: { eventId, campaignId }, update: {} });
      if (record.campaignId !== campaignId) throw new FotoOwlError(409, "This gallery is already assigned to another event.");
    });
  } catch {
    await prisma.campaign.updateMany({ where: { id: campaignId, fotoowlEventId: null, fotoowlSyncStatus: "CREATING", fotoowlSyncStartedAt: startedAt },
      data: { fotoowlSyncStatus: "REVIEW", fotoowlSyncError: recoveryMessage } });
  }
}

async function importGallery(eventId: number): Promise<"imported" | "recovered" | "skipped"> {
  if (await prisma.fotoowlSyncedGallery.findUnique({ where: { eventId } })) return "skipped";
  const existing = await prisma.campaign.findUnique({ where: { fotoowlEventId: eventId } });
  if (existing) {
    await prisma.fotoowlSyncedGallery.upsert({ where: { eventId }, create: { eventId, campaignId: existing.id }, update: {} });
    return "skipped";
  }
  const gallery = await getFotoowlGallery(eventId);
  if (gallery.is_expired) return "skipped";
  // A title alone cannot establish identity. Recover only with the reserved
  // key AND the exact name/date submitted in the original create request.
  const key = gallery.share_key ? await prisma.fotoowlCreationKey.findUnique({ where: { shareKey: gallery.share_key } }) : null;
  if (key && (key.expectedName !== gallery.name || key.expectedDate !== galleryDate(gallery.date))) return "skipped";
  const origin = key ? await prisma.campaign.findUnique({ where: { id: key.campaignId } }) : null;
  if (key && !origin) {
    await prisma.fotoowlSyncedGallery.upsert({ where: { eventId }, create: { eventId, campaignId: key.campaignId }, update: {} });
    return "skipped";
  }
  if (origin) {
    if (!origin.fotoowlEventId && ["QUEUED", "CREATING", "REVIEW"].includes(origin.fotoowlSyncStatus) && !origin.deletedAt && !origin.standaloneActivity) {
      await prisma.$transaction(async tx => {
        const updated = await tx.campaign.updateMany({ where: { id: origin.id, fotoowlEventId: null, fotoowlSyncStatus: { in: ["QUEUED", "CREATING", "REVIEW"] } },
          data: { fotoowlEventId: eventId, fotoowlSyncStatus: "LINKED", fotoowlSyncError: null, fotoowlSyncStartedAt: null } });
        if (!updated.count) throw new FotoOwlError(409, "The event connection changed during sync. Try again.");
        await tx.fotoowlSyncedGallery.create({ data: { eventId, campaignId: origin.id } });
      });
      return "recovered";
    }
    await prisma.fotoowlSyncedGallery.upsert({ where: { eventId }, create: { eventId, campaignId: origin.id }, update: {} });
    return "skipped";
  }
  const newCode = await generateUniqueCampaignCode();
  await prisma.$transaction(async tx => {
    const campaign = await tx.campaign.create({ data: {
      name: gallery.name, code: newCode, fotoowlEventId: eventId, fotoowlSyncStatus: "LINKED",
      status: "DRAFT", goLiveAt: null, organizationId: null,
      // FotoOwl dates do not specify event times. Keep those unset until an
      // admin confirms them, including the end time used for 15-day access.
      eventDescription: gallery.description || null,
      venue: gallery.location || null,
    } });
    await tx.fotoowlSyncedGallery.create({ data: { eventId, campaignId: campaign.id } });
  });
  return "imported";
}

export async function syncFotoowlEvents() {
  if (!fotoowlConfigured()) throw new FotoOwlError(503, "Configure the FotoOwl API key before syncing events.");
  const leaseToken = randomUUID();
  await prisma.fotoowlSyncCursor.upsert({ where: { id: "singleton" }, create: { id: "singleton", page: 0, offset: 0 }, update: {} });
  const claim = await prisma.fotoowlSyncCursor.updateMany({ where: { id: "singleton", OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] },
    data: { leaseToken, leaseUntil: new Date(Date.now() + 6 * 60_000) } });
  if (!claim.count) throw new FotoOwlError(409, "Event sync is already running. Please check again shortly.");
  const result = { imported: 0, recovered: 0, skipped: 0, connected: 0, needsReview: 0, hasMore: false };
  try {
    await prisma.campaign.updateMany({ where: { fotoowlSyncStatus: "CREATING", fotoowlSyncStartedAt: { lt: new Date(Date.now() - 10 * 60_000) }, fotoowlEventId: null },
      data: { fotoowlSyncStatus: "REVIEW", fotoowlSyncError: recoveryMessage } });
    const cursor = (await prisma.fotoowlSyncCursor.findUnique({ where: { id: "singleton" } }))!;
    const galleries = await listFotoowlGalleries(cursor.page, "", 0);
    let offset = cursor.offset;
    // Limit each invocation; persist progress per gallery so the next click or
    // cron continues where it stopped. A completed scan wraps to find new work.
    for (const gallery of galleries.slice(offset, offset + 5)) {
      if (gallery.expired) result.skipped++;
      else {
        try { result[await importGallery(gallery.id)]++; }
        catch (error) {
          if (error instanceof FotoOwlError && error.status === 400) result.skipped++;
          else throw error;
        }
      }
      offset++;
      await prisma.fotoowlSyncCursor.updateMany({ where: { id: "singleton", leaseToken }, data: { offset } });
    }
    const finishedPage = offset >= galleries.length;
    const finishedScan = finishedPage && galleries.length < 20;
    result.hasMore = !finishedScan;
    await prisma.fotoowlSyncCursor.updateMany({ where: { id: "singleton", leaseToken },
      data: { page: finishedScan ? 0 : finishedPage ? cursor.page + 1 : cursor.page, offset: finishedPage ? 0 : offset } });
    const queued = await prisma.campaign.findMany({ where: { fotoowlSyncStatus: "QUEUED", fotoowlEventId: null, startDate: { not: null }, deletedAt: null, cancelledAt: null, standaloneActivity: false },
      select: { id: true }, orderBy: { createdAt: "asc" }, take: 2 });
    for (const campaign of queued) {
      await ensureFotoowlGallery(campaign.id);
      const updated = await prisma.campaign.findUnique({ where: { id: campaign.id }, select: { fotoowlEventId: true } });
      if (updated?.fotoowlEventId) result.connected++;
    }
    result.needsReview = await prisma.campaign.count({ where: { fotoowlSyncStatus: "REVIEW", deletedAt: null } });
    result.hasMore ||= (await prisma.campaign.count({ where: { fotoowlSyncStatus: "QUEUED", fotoowlEventId: null, startDate: { not: null }, deletedAt: null, cancelledAt: null, standaloneActivity: false } })) > 0;
    await prisma.fotoowlSyncCursor.updateMany({ where: { id: "singleton", leaseToken }, data: { lastSyncedAt: new Date() } });
    return result;
  } finally {
    await prisma.fotoowlSyncCursor.updateMany({ where: { id: "singleton", leaseToken }, data: { leaseToken: null, leaseUntil: null } });
  }
}
