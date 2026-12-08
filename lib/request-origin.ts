import type { NextRequest } from "next/server";

export function hasSameRequestOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const supplied = new URL(origin);
    if (supplied.origin !== origin || !["http:", "https:"].includes(supplied.protocol)) return false;
    // Next.js can normalize 127.0.0.1 to localhost in nextUrl. The actual
    // Host header preserves the address the browser requested. Do not trust
    // arbitrary forwarded-host headers for this check.
    const host = req.headers.get("host") || req.nextUrl.host;
    return supplied.host === host && supplied.protocol === req.nextUrl.protocol;
  } catch { return false; }
}
