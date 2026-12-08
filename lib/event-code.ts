import crypto from "crypto";
import { prisma } from "./prisma";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O/0/I/1 to avoid confusion — same set as campaign codes

function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return out;
}

/**
 * Generates a unique, human-enterable event registration code (e.g.
 * "8XK293R4"). This is the same string that's QR-encoded and handed to the
 * participant — staff can either scan the QR or type this code in at the
 * door, so it needs to stay short enough to key in by hand but random
 * enough that codes can't be guessed.
 */
export async function generateUniqueEventCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomCode(8);
    const existing = await prisma.eventRegistration.findUnique({ where: { uniqueCode: code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique registration code, please retry.");
}

/**
 * Generates a unique, human-enterable ticket code (e.g. "8XK293R4") — same
 * scheme as generateUniqueEventCode above, just checked against Ticket
 * instead of EventRegistration. This is what gets QR-encoded and scanned
 * at the gate for native (Razorpay-purchased) tickets.
 */
export async function generateUniqueTicketCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomCode(8);
    const existing = await prisma.ticket.findUnique({ where: { uniqueCode: code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique ticket code, please retry.");
}


/**
 * Generates the access code for a campaign's public Live Dashboard link
 * (see Campaign.liveDashboardAccessCode in prisma/schema.prisma) — same
 * alphabet as the event/ticket codes above (no O/0/I/1) so it reads and
 * types cleanly off a printed sign or read aloud over the phone. Doesn't
 * need a uniqueness check like the codes above: it's a per-campaign shared
 * secret, not a lookup key, so a collision with another campaign's code is
 * harmless (each check is scoped to one campaignId already).
 */
export function generateLiveDashboardAccessCode(): string {
  return randomCode(6);
}
