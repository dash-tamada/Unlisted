import { NextRequest } from "next/server";
import { seed } from "./seed";
import { createStaffSessionToken, STAFF_COOKIE_NAME } from "@/lib/staff-auth";
import { createCustomerSessionToken, CUSTOMER_COOKIE_NAME } from "@/lib/customer-auth";

export const ACTORS: Record<string, () => Record<string, string>> = {
  anonymous: () => ({}),
  customer: () => ({ [CUSTOMER_COOKIE_NAME]: createCustomerSessionToken("cust_plain", 0) }),
  platformAdmin: () => ({ [CUSTOMER_COOKIE_NAME]: createCustomerSessionToken("cust_admin", 0) }),
  adminMobile: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_adminMobile", 0) }),
  partnerA: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_partnerA", 0) }),
  partnerAdminA: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_padminA", 0) }),
  staffA: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_staffA", 0) }),
  gateA: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_gateA", 0) }),
  orphanPartner: () => ({ [STAFF_COOKIE_NAME]: createStaffSessionToken("su_orphanPartner", 0) }),
};

export async function probe(opts: {
  route: string; method: string; actor: keyof typeof ACTORS | "raw";
  cookies?: Record<string, string>; params?: Record<string, string>; url?: string; body?: any;
}): Promise<{ status: number; body: any; threw?: string }> {
  seed();
  const jar = opts.actor === "raw" ? opts.cookies || {} : { ...ACTORS[opts.actor](), ...(opts.cookies || {}) };
  (globalThis as any).__QA_COOKIES = jar;
  (globalThis as any).__QA_HEADERS = {};
  const mod: any = await import("@/" + opts.route);
  const handler = mod[opts.method];
  if (!handler) return { status: -1, body: `no ${opts.method} export` };
  const cookieHeader = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
  const init: any = { method: opts.method, headers: { cookie: cookieHeader, "content-type": "application/json" } };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const req = new NextRequest(opts.url || "http://localhost:3000/api/test", init);
  try {
    const res = await handler(req, { params: opts.params || {} });
    let body: any = null;
    try { body = await res.json(); } catch { body = "<non-json>"; }
    return { status: res.status, body };
  } catch (err: any) {
    return { status: 500, body: null, threw: (err&&err.stack? String(err.stack).split("\n").slice(0,4).join(" | "):String(err)) };
  }
}
