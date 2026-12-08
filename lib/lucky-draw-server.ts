import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import type { LuckyDrawPrize } from "@/lib/lucky-draw";

// Server-only half of the lucky draw. Split out from lib/lucky-draw.ts
// because that module is imported by the admin page (a client component),
// and node crypto / prisma can't be bundled for the browser.

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function generateUniqueDrawCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += ALPHABET[bytes[i] % ALPHABET.length];
    const existing = await prisma.luckyDraw.findUnique({ where: { code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique draw code, please retry.");
}

/** Fisher-Yates using crypto randomness rather than Math.random. A draw
 *  decides who gets a prize; the shuffle behind it should not be something
 *  anyone can argue was predictable. */
export function secureShuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Assigns winners prize by prize, in order, never twice to the same person.
 *  Returns fewer winners than slots when there aren't enough entrants —
 *  that's a real outcome, not an error, and the caller reports it. */
export function pickWinners(
  entrants: { id: string; mobile: string }[],
  prizes: LuckyDrawPrize[]
): { submissionId: string; mobile: string; prizeId: string; prizeTitle: string; position: number }[] {
  const pool = secureShuffle(entrants);
  const winners: { submissionId: string; mobile: string; prizeId: string; prizeTitle: string; position: number }[] = [];
  let cursor = 0;

  for (const prize of prizes) {
    for (let i = 0; i < prize.winnerCount; i++) {
      if (cursor >= pool.length) return winners;
      const entrant = pool[cursor++];
      winners.push({
        submissionId: entrant.id,
        mobile: entrant.mobile,
        prizeId: prize.id,
        prizeTitle: prize.title || "Prize",
        position: i + 1,
      });
    }
  }

  return winners;
}

