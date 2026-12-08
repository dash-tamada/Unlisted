import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Codes for counter-collected wheel prizes. Same alphabet and length as
 * event registration and ticket codes (lib/event-code.ts) — no O/0 or I/1,
 * eight characters — because the failure mode is identical: someone reads
 * it off a phone screen and keys it into a staff device at a loud counter.
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Just the slice of the Prisma surface this needs, so it accepts either the
 *  client or a transaction client from inside prisma.$transaction(). */
type RewardClaimClient = Pick<Prisma.TransactionClient, "rewardClaim">;

function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return out;
}

/**
 * Generates a unique, human-enterable reward collection code (e.g.
 * "8XK293R4"). Pass the transaction client when calling from inside the
 * spin transaction, so the uniqueness check sees rows written earlier in
 * that same transaction. The unique index on RewardClaim.uniqueCode is
 * still the real guarantee — this loop only keeps collisions from ever
 * reaching it in practice.
 */
export async function generateUniqueRewardCode(client: RewardClaimClient = prisma): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomCode(8);
    const existing = await client.rewardClaim.findUnique({ where: { uniqueCode: code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique reward code, please retry.");
}
