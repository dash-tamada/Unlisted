import { prisma } from "./prisma";

const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // lowercase, no o/0/i/1/l — this ends up in a shared URL

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function randomSuffix(length = 5): string {
  let out = "";
  for (let i = 0; i < length; i++) out += SLUG_ALPHABET[Math.floor(Math.random() * SLUG_ALPHABET.length)];
  return out;
}

/** Turns a Tracking Link's display name ("WhatsApp Promotion") into a
 *  short, unique, URL-safe slug ("whatsapp-promotion", or
 *  "whatsapp-promotion-x7k2q" if that base is already taken) — this is
 *  what appears in the shareable /go/<slug> URL, so it's generated once at
 *  creation and never changed afterward (see the tracking-links PATCH
 *  route, which deliberately doesn't allow editing it). */
export async function generateUniqueTrackingLinkSlug(name: string): Promise<string> {
  const base = slugify(name) || "link";

  const existing = await prisma.trackingLink.findUnique({ where: { slug: base } });
  if (!existing) return base;

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `${base}-${randomSuffix()}`;
    const clash = await prisma.trackingLink.findUnique({ where: { slug: candidate } });
    if (!clash) return candidate;
  }
  throw new Error("Could not generate a unique tracking link slug, please retry.");
}

/** Public, shareable URL for a Tracking Link — this is what actually gets
 *  put on WhatsApp/Instagram/an influencer's bio, not the campaign's own
 *  URL directly, so the click can be attributed before the visitor lands
 *  on the event page (see app/go/[slug]/route.ts). */
export function trackingLinkPublicUrl(slug: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/go/${slug}`;
}
