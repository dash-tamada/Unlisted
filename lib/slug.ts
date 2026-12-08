import crypto from "crypto";
import { prisma } from "./prisma";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O/0/I/1 to avoid confusion

function randomCode(length = 6): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return out;
}

/** Generates a unique, human-friendly campaign code (e.g. 8XK29D). */
export async function generateUniqueCampaignCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomCode(6);
    const existing = await prisma.campaign.findUnique({ where: { code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique campaign code, please retry.");
}

export function campaignPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${code}`;
}

/** Public URL for a campaign's self-service Event Registration page. */
export function eventRegistrationPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${code}/event/register`;
}

/** Public URL for a registrant's own pass / ticket (the success page that
 *  renders the designed Premium Pass, or the plain ticket card when the pass
 *  isn't enabled). Reached with the registration's high-entropy publicToken —
 *  same "unguessable id is the access control" model as every other public
 *  link here — so it's safe to drop into the WhatsApp confirmation. */
export function eventPassPublicUrl(code: string, registrationToken: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${code}/event/success?id=${encodeURIComponent(registrationToken)}`;
}

/** Public URL for the server-rendered PNG of a registrant's Premium Pass —
 *  what WhatsApp fetches as the confirmation's image header (see
 *  app/api/public/event-registrations/[id]/pass-image/route.tsx). Same
 *  unguessable-token access model as the pass page above. */
export function eventPassImagePublicUrl(registrationToken: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/public/event-registrations/${encodeURIComponent(registrationToken)}/pass-image`;
}

/** Public URL for a customer to view a specific native ticket order again —
 *  the "your ticket" confirmation card (QR codes included), reachable any
 *  time after checkout, not just in the instant right after paying. This is
 *  what the post-purchase confirmation SMS links to (see
 *  lib/tickets.ts#finalizePaidOrder) so tapping the text takes the buyer
 *  straight to their QR instead of back to the general event page. */
export function orderPublicUrl(orderId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/orders/${orderId}`;
}

/** Public URL for a single ticket's own QR code PNG (see
 *  app/api/public/tickets/[id]/qrcode/route.ts) — unauthenticated, reached
 *  with just the ticket's own cuid, same "unguessable id is the access
 *  control" model as every other public link in this file. This is what
 *  lets an outside service like Twilio/WhatsApp fetch a specific ticket's
 *  real QR image server-side (no cookies/session) to attach as WhatsApp
 *  media — see lib/tickets.ts#finalizePaidOrder's media template send. */
export function ticketQrPublicUrl(ticketId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/public/tickets/${ticketId}/qrcode`;
}

/** Public URL for an order-level "Booking ID" QR code PNG (see
 *  app/api/public/orders/[id]/qrcode/route.ts) — same unauthenticated,
 *  unguessable-id model as ticketQrPublicUrl above. Encodes the same
 *  Booking ID display string shown everywhere else (order.id.slice(-8).
 *  toUpperCase()), NOT any individual ticket's real check-in code — see
 *  that route's doc comment for why the two aren't interchangeable. */
export function orderQrPublicUrl(orderId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/public/orders/${orderId}/qrcode`;
}

/** Public URL for a campaign's storefront event details / ticket purchase
 *  page (app/campaign/[code]/event/page.tsx) — what a customer lands on to
 *  actually buy tickets, as opposed to eventRegistrationPublicUrl's RSVP
 *  form. Used by app/api/campaigns/[id]/storefront-qrcode/route.ts to
 *  generate the "QR Code" download on the Events list. */
export function eventStorefrontPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/campaign/${code}/event`;
}

/** Public "Get Directions" redirect for an event (see
 *  app/venue/[code]/route.ts) — 302s to Campaign.venueLink (the maps/
 *  directions URL an admin set), falling back to the event page itself when
 *  no venueLink is set. This indirection exists specifically so the venue
 *  can be a tappable BUTTON on a WhatsApp template (see
 *  lib/pinnacle-whatsapp.ts#sendPinnacleEventReminder): Meta's "dynamic URL"
 *  template buttons only let the SUFFIX of a button's URL vary per send —
 *  the base domain is fixed forever at template-approval time — so an
 *  arbitrary per-event Google Maps link can't be the button target
 *  directly. Routing every event's button through this one same-domain
 *  path (with just the campaign code as the variable suffix) is what makes
 *  a single approved template work for every event's own venue. */
export function venueDirectionsPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/venue/${code}`;
}
