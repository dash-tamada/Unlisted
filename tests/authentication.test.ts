import test, { describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { probe } from "./support/probe";
import { STAFF_COOKIE_NAME, createStaffSessionToken } from "@/lib/staff-auth";
import { CUSTOMER_COOKIE_NAME } from "@/lib/customer-auth";
import { IDS } from "./support/seed";

/**
 * Session-token regression suite. Exercises lib/staff-auth.ts and
 * lib/customer-auth.ts through a real route, so a change to either the token
 * format or the guard chain is caught here.
 *
 * Run: npm run test:security
 */

const SECRET = process.env.NEXTAUTH_SECRET as string;
const ROUTE = { route: "app/api/campaigns/[id]/orders/route.ts", method: "GET", params: { id: IDS.campB } };

function token(id: string, exp: number, secret: string, sessionVersion = 0) {
  const payload = `${id}.${exp}.${sessionVersion}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

function mangle(fn: (parts: string[]) => void) {
  const decoded = Buffer.from(createStaffSessionToken("su_partnerA", 0), "base64url").toString();
  const parts = decoded.split(".");
  fn(parts);
  return Buffer.from(parts.join(".")).toString("base64url");
}

async function statusFor(cookies: Record<string, string>) {
  const r = await probe({ ...ROUTE, actor: "raw", cookies } as any);
  return r.status;
}

describe("staff session tokens", () => {
  test("rejects a tampered signature", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: mangle((p) => (p[3] = "0".repeat(64))) }), 401);
  });

  test("rejects a swapped subject with the original signature", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: mangle((p) => (p[0] = "su_adminMobile")) }), 401);
  });

  test("rejects an expired token even with a valid signature", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: token("su_adminMobile", Date.now() - 1000, SECRET) }), 401);
  });

  test("rejects a token signed with the insecure fallback secret", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: token("su_adminMobile", Date.now() + 86400000, "dev-only-insecure-secret") }), 401);
  });

  test("rejects a token for a staff row that no longer exists", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: token("deleted_staff_id", Date.now() + 86400000, SECRET) }), 401);
  });

  test("rejects malformed, empty and oversized cookies", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: "not-a-token" }), 401);
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: "" }), 401);
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: "A".repeat(100000) }), 401);
  });

  test("a customer id in the staff cookie slot is not a staff session", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: token("cust_admin", Date.now() + 86400000, SECRET) }), 401);
  });

  test("a staff id in the customer cookie slot is not an admin session", async () => {
    assert.equal(await statusFor({ [CUSTOMER_COOKIE_NAME]: token("su_partnerA", Date.now() + 86400000, SECRET) }), 401);
  });

  // The expiry is carried inside the signed token and is never bounded
  // server-side, so a token is valid for whatever lifetime it was minted
  // with and cannot be revoked before then. Documents current behaviour;
  // flip to 401 if a server-side max-age or session store is introduced.
  test("KNOWN: an over-long expiry inside a validly signed token is accepted", async () => {
    assert.equal(await statusFor({ [STAFF_COOKIE_NAME]: token("su_adminMobile", Date.now() + 3.15e11, SECRET) }), 200);
  });
});

describe("unauthenticated access", () => {
  test("no cookies at all is 401", async () => {
    assert.equal(await statusFor({}), 401);
  });

  test("a plain signed-in customer is not an admin", async () => {
    assert.equal(await statusFor({ [CUSTOMER_COOKIE_NAME]: token("cust_plain", Date.now() + 86400000, SECRET) }), 401);
  });
});
