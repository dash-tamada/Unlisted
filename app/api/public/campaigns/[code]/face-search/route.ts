import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";
import { normalizeMobileKey } from "@/lib/coupon-math";
import { checkRateLimit } from "@/lib/rate-limit";
import { loadProfilePhoto, profilePhotoUrl } from "@/lib/fotoowl-profile-photo";
import { hasSameRequestOrigin } from "@/lib/request-origin";
import { createFaceSearch, listMatchedPhotos, fotoowlConfigured, FotoOwlError } from "@/lib/fotoowl";
import { FACE_CONSENT_TEXT, FACE_CONSENT_VERSION, MAX_SELFIE_BYTES, eventPhotoAccessWindow, type PhotoPage } from "@/lib/fotoowl-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const CACHE_MS = 2 * 60_000;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
type Cache = { version: 1; customerId: string; eventId: number; attempts: number; pages: Record<string, PhotoPage & { at: number }> };
function cacheFor(value: Prisma.JsonValue | null): Cache | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value.version === 1 && typeof value.customerId === "string" && typeof value.eventId === "number" && typeof value.attempts === "number" && value.pages && typeof value.pages === "object"
    ? value as unknown as Cache : null;
}

async function context(req: NextRequest, code: string, withdrawal = false) {
  const customer = await getCustomerSession(req);
  if (!customer?.mobile) return { error: reply({ error: "Sign in with the phone number used for your booking.", signInRequired: true }, 401) };
  const campaign = await prisma.campaign.findUnique({ where: { code: code.toUpperCase() } });
  if (!campaign) return { error: reply({ error: "Event not found." }, 404) };
  if (!withdrawal) {
    if (!campaign.goLiveAt || campaign.deletedAt || campaign.cancelledAt || campaign.standaloneActivity) return { error: reply({ error: "Photo search is not available for this event." }, 404) };
  }
  const tickets = await prisma.ticket.findMany({
    where: { campaignId: campaign.id, ...(withdrawal ? {} : { status: { not: "VOID" as const } }), order: {
      ...(withdrawal ? {} : { status: "PAID" as const }),
      OR: [{ customerId: customer.id }, { buyerMobile: { endsWith: normalizeMobileKey(customer.mobile) } }],
    } },
    select: { id: true, uniqueCode: true }, orderBy: { id: "asc" },
  });
  if (!tickets.length) return { error: reply({ code: "TICKET_REQUIRED", error: "We couldn't find a purchased ticket for this event on your account. Sign in with the phone number used to buy your ticket to find your pics." }, 403) };
  if (!withdrawal) {
    if (!campaign.fotoowlEventId) return { error: reply({ error: "The organiser has not connected this event's photos yet." }, 409) };
    const window = eventPhotoAccessWindow(campaign);
    if (!window.open) return { error: reply({ error: window.reason, expiresAt: window.expiresAt }, 403) };
    if (!fotoowlConfigured()) return { error: reply({ error: "Photo search is not configured yet." }, 503) };
  }
  return { customer, campaign, tickets, expiresAt: eventPhotoAccessWindow(campaign).expiresAt };
}

function failure(error: unknown) {
  return reply({ error: error instanceof FotoOwlError ? error.message : "Photo search is temporarily unavailable. Please try again." }, error instanceof FotoOwlError ? error.status : 503);
}

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  try {
    const ctx = await context(req, params.code);
    if (ctx.error) return ctx.error;
    const ticketId = req.nextUrl.searchParams.get("ticketId") || ctx.tickets[0].id;
    if (!ctx.tickets.some(t => t.id === ticketId)) return reply({ error: "Ticket not found." }, 403);
    const page = Number(req.nextUrl.searchParams.get("page") || "0");
    if (!Number.isInteger(page) || page < 0 || page > 200) return reply({ error: "Invalid photo page." }, 400);
    const [consent, match] = await Promise.all([
      prisma.faceConsent.findUnique({ where: { mobile: ctx.customer.mobile! } }),
      prisma.faceMatch.findUnique({ where: { ticketId } }),
    ]);
    const cache = match ? cacheFor(match.cachedImages) : null;
    const validConsent = !!consent && !consent.revokedAt && consent.consentText === `${FACE_CONSENT_VERSION}: ${FACE_CONSENT_TEXT}`;
    const ownsSearch = cache?.customerId === ctx.customer.id && cache.eventId === ctx.campaign.fotoowlEventId;
    const hasSearch = validConsent && ownsSearch && !!match && match.fotoowlRequestId > 0;
    const base = { tickets: ctx.tickets, ticketId, expiresAt: ctx.expiresAt, hasSearch, consentVersion: FACE_CONSENT_VERSION,
      profilePhotoUrl: profilePhotoUrl(ctx.customer.photoUrl, ctx.customer.id) };
    if (!hasSearch || !match || !cache) return reply({ ...base, photos: [], hasMore: false,
      pending: ownsSearch && match?.fotoowlRequestId === 0 });
    const cached = cache.pages[String(page)];
    if (cached && Date.now() - cached.at < CACHE_MS) return reply({ ...base, ...cached, cached: true });
    const limit = await checkRateLimit("fotoowl-photos", ctx.customer.id, 30, 60, { failClosed: process.env.NODE_ENV === "production" });
    if (!limit.ok) return reply({ error: "Please wait a minute before loading more photos." }, 429);
    const result = await listMatchedPhotos(ctx.campaign.fotoowlEventId!, match.fotoowlRequestId, match.fotoowlRequestKey, page);
    // Recheck after I/O so withdrawal, cancellation or relinking during the call
    // cannot return a response from the former access state.
    const current = await context(req, params.code);
    const currentConsent = await prisma.faceConsent.findUnique({ where: { mobile: ctx.customer.mobile! } });
    if (current.error) return current.error;
    if (!currentConsent || currentConsent.revokedAt || current.campaign.fotoowlEventId !== cache.eventId || !current.tickets.some(t => t.id === ticketId)) return reply({ error: "Photo access changed. Reload this page." }, 409);
    const pages = Object.fromEntries(Object.entries(cache.pages).filter(([, p]) => Date.now() - p.at < CACHE_MS).slice(-19));
    const saved = await prisma.faceMatch.updateMany({ where: { id: match.id, fotoowlRequestId: match.fotoowlRequestId },
      data: { cachedImages: { ...cache, pages: { ...pages, [String(page)]: { ...result, at: Date.now() } } } as unknown as Prisma.InputJsonValue, fetchedAt: new Date() } });
    if (!saved.count) return reply({ error: "Photo access changed. Reload this page." }, 409);
    return reply({ ...base, ...result });
  } catch (error) { return failure(error); }
}

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  try {
    if (!hasSameRequestOrigin(req)) return reply({ error: "Invalid origin." }, 403);
    const ctx = await context(req, params.code);
    if (ctx.error) return ctx.error;
    if (Number(req.headers.get("content-length")) > MAX_SELFIE_BYTES + 64_000) return reply({ error: "Use a selfie smaller than 3 MB." }, 413);
    const form = await req.formData().catch(() => null);
    if (!form || form.get("consentVersion") !== FACE_CONSENT_VERSION || form.get("consent") !== "true") return reply({ error: "Please agree to use your profile photo for face search." }, 400);
    const ticketId = form.get("ticketId");
    if (typeof ticketId !== "string" || !ctx.tickets.some(t => t.id === ticketId)) return reply({ error: "Ticket not found." }, 403);
    const limited = await checkRateLimit("fotoowl-create", ctx.customer.id, 5, 3600, { failClosed: process.env.NODE_ENV === "production" });
    if (!limited.ok) return reply({ error: "You have made several searches. Please try again later." }, 429);

    const consentText = `${FACE_CONSENT_VERSION}: ${FACE_CONSENT_TEXT}`;
    const now = new Date();
    const cache: Cache = { version: 1, customerId: ctx.customer.id, eventId: ctx.campaign.fotoowlEventId!, attempts: 1, pages: {} };
    const old = await prisma.faceMatch.findUnique({ where: { ticketId } });
    const oldCache = old ? cacheFor(old.cachedImages) : null;
    if (old) {
      if (oldCache?.customerId !== ctx.customer.id || oldCache.eventId !== cache.eventId) return reply({ error: "This ticket already has a photo search. Contact the organiser to reset it." }, 409);
      if (old.fotoowlRequestId > 0) {
        await prisma.faceConsent.upsert({ where: { mobile: ctx.customer.mobile! },
          create: { id: randomUUID(), mobile: ctx.customer.mobile!, consentText }, update: { consentText, consentedAt: now, revokedAt: null } });
        return reply({ success: true, ticketId, existing: true });
      }
      if (old.fotoowlRequestId === 0) return reply({ error: "Your search is still being processed. Reopen the gallery shortly; contact the organiser if it does not complete." }, 409);
      if (oldCache.attempts >= 5 || now.getTime() - old.updatedAt.getTime() < 60_000) return reply({ error: "Please wait before trying again. Contact the organiser after repeated failures." }, 429);
      cache.attempts = oldCache.attempts + 1;
    }
    const selfie = await loadProfilePhoto(ctx.customer.photoUrl, ctx.customer.id);
    const id = old?.id || randomUUID();
    // Claim the unique ticket row BEFORE sending a metered search. Concurrent
    // submissions lose either the unique insert or the compare-and-swap update.
    try {
      await prisma.$transaction(async tx => {
        if (old) {
          const claim = await tx.faceMatch.updateMany({ where: { id, fotoowlRequestId: -1, updatedAt: old.updatedAt },
            data: { fotoowlRequestId: 0, updatedAt: now, cachedImages: cache as unknown as Prisma.InputJsonValue } });
          if (!claim.count) throw new FotoOwlError(409, "A photo search is already in progress.");
        } else await tx.faceMatch.create({ data: { id, ticketId, campaignId: ctx.campaign.id, fotoowlRequestId: 0, fotoowlRequestKey: "",
          cachedImages: cache as unknown as Prisma.InputJsonValue, expiresAt: new Date(ctx.expiresAt!), updatedAt: now } });
        await tx.faceConsent.upsert({ where: { mobile: ctx.customer.mobile! },
          create: { id: randomUUID(), mobile: ctx.customer.mobile!, consentText }, update: { consentText, consentedAt: now, revokedAt: null } });
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") return reply({ error: "A photo search is already in progress." }, 409);
      throw error;
    }
    try {
      const result = await createFaceSearch(cache.eventId, selfie);
      const saved = await prisma.faceMatch.updateMany({ where: { id, fotoowlRequestId: 0 }, data: {
        fotoowlRequestId: result.request_id, fotoowlRequestKey: result.request_key, updatedAt: new Date(),
      } });
      if (!saved.count) return reply({ error: "Photo access changed while the search was running. Reload this page." }, 409);
      return reply({ success: true, ticketId });
    } catch (error) {
      await prisma.faceMatch.updateMany({ where: { id, fotoowlRequestId: 0 }, data: { fotoowlRequestId: -1, updatedAt: new Date() } });
      throw error;
    }
  } catch (error) { return failure(error); }
}

export async function DELETE(req: NextRequest, { params }: { params: { code: string } }) {
  try {
    if (!hasSameRequestOrigin(req)) return reply({ error: "Invalid origin." }, 403);
    const ctx = await context(req, params.code, true);
    if (ctx.error) return ctx.error;
    await prisma.$transaction(async tx => {
      await tx.faceConsent.updateMany({ where: { mobile: ctx.customer.mobile! }, data: { revokedAt: new Date() } });
      // Remove every search belonging to this customer; otherwise a later new
      // consent could accidentally reveal a previously withdrawn match set.
      await tx.faceMatch.deleteMany({ where: { cachedImages: { path: ["customerId"], equals: ctx.customer.id } } });
    });
    return reply({ success: true, message: "Photo search is turned off. To request removal of data held by FotoOwl, contact the organiser." });
  } catch (error) { return failure(error); }
}
