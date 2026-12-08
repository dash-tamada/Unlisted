import { prisma } from "@/lib/prisma";
import crypto from "crypto";

/** Short, unambiguous public code for a form's shareable link. Same alphabet
 *  idea as campaign codes — no O/0 or I/1, because these get read off a
 *  printed standee and typed in by hand. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function generateUniqueFormCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += ALPHABET[bytes[i] % ALPHABET.length];
    const existing = await prisma.registrationForm.findUnique({ where: { code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique form code, please retry.");
}
