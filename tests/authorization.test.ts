import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { probe } from "./support/probe";
import { IDS } from "./support/seed";

/**
 * Tenant-isolation and privilege-escalation regression suite.
 *
 * Fixtures (tests/support/seed.ts): two organizations, A and B. Every case
 * below drives an ORGANIZATION-A actor at ORGANIZATION-B's data, or at
 * platform-global configuration. The assertion is always the same: the
 * request must be refused with 401 or 403. A 2xx — or any status that shows
 * the handler got past its guard and into business logic — is a failure.
 *
 * Run: npm run test:security
 */

const DENIED = [401, 403];

async function assertDenied(actor: string, c: { route: string; method: string; params?: any; body?: any }, what: string) {
  const r = await probe({ ...c, actor: actor as any });
  assert.ok(
    DENIED.includes(r.status),
    `${actor} reached ${what} — expected 401/403, got ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`
  );
}

/** Actors that belong to Organization A, or to no organization at all. None
 *  of them may touch Organization B's data or platform-global config. */
const ORG_A_ACTORS = ["partnerA", "partnerAdminA"];
/** A PARTNER_ADMIN whose Organization row was deleted: StaffUser.organizationId
 *  is SET NULL by the FK, so the suspended-organization check in
 *  requireAdminSession() is skipped entirely. Must still be denied. */
const ORPHAN = "orphanPartner";

const ORG_B_RESOURCES: { name: string; route: string; method: string; params?: any; body?: any }[] = [
  { name: "list another org's ticket orders (buyer PII)", route: "app/api/campaigns/[id]/orders/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "cancel another org's paid order", route: "app/api/campaigns/[id]/orders/[orderId]/cancel/route.ts", method: "POST", params: { id: IDS.campB, orderId: IDS.orderB } },
  { name: "list another org's event registrations", route: "app/api/campaigns/[id]/registrations/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "export another org's registrations", route: "app/api/campaigns/[id]/registrations/export/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "modify another org's registration", route: "app/api/campaigns/[id]/registrations/[registrationId]/route.ts", method: "PATCH", params: { id: IDS.campB, registrationId: IDS.regB }, body: { status: "REJECTED" } },
  { name: "read another org's results", route: "app/api/campaigns/[id]/results/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "DELETE ALL of another org's results", route: "app/api/campaigns/[id]/results/route.ts", method: "DELETE", params: { id: IDS.campB } },
  { name: "read another org's rankings", route: "app/api/campaigns/[id]/rankings/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "list another org's walk-ins", route: "app/api/campaigns/[id]/walkins/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "export another org's walk-ins", route: "app/api/campaigns/[id]/walkins/export/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "list another org's assigned staff", route: "app/api/campaigns/[id]/staff/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "assign own staff to another org's event", route: "app/api/campaigns/[id]/staff/route.ts", method: "POST", params: { id: IDS.campB }, body: { staffId: "su_staffA" } },
  { name: "read another org's quiz questions", route: "app/api/campaigns/[id]/questions/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "list another org's event photos", route: "app/api/campaigns/[id]/photos/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "mint an upload token for another org's event", route: "app/api/campaigns/[id]/photos/upload-token/route.ts", method: "POST", params: { id: IDS.campB }, body: {} },
  { name: "generate another org's event QR", route: "app/api/campaigns/[id]/qrcode/route.ts", method: "GET", params: { id: IDS.campB } },
  { name: "generate another org's registration QR", route: "app/api/campaigns/[id]/event/qrcode/route.ts", method: "GET", params: { id: IDS.campB } },
];

const GLOBAL_CONFIG: { name: string; route: string; method: string; params?: any; body?: any }[] = [
  { name: "read platform GST identity", route: "app/api/settings/gst/route.ts", method: "GET" },
  { name: "rewrite platform GSTIN / legal name", route: "app/api/settings/gst/route.ts", method: "PATCH", body: { gstLegalName: "ATTACKER LTD" } },
  { name: "change platform refund policy", route: "app/api/settings/refund/route.ts", method: "PATCH", body: { gatewayFeeBp: 9999 } },
  { name: "rewrite site legal pages", route: "app/api/settings/pages/route.ts", method: "PATCH", body: { termsContent: "attacker content" } },
  { name: "rewrite site social links", route: "app/api/settings/social/route.ts", method: "PATCH", body: { instagramUrl: "https://attacker.example" } },
  { name: "list platform advertisements", route: "app/api/advertisements/route.ts", method: "GET" },
  { name: "create a platform advertisement", route: "app/api/advertisements/route.ts", method: "POST", body: { imageUrl: "https://attacker.example/x.png", linkUrl: "https://attacker.example", placement: "TOP" } },
  { name: "delete a platform advertisement", route: "app/api/advertisements/[id]/route.ts", method: "DELETE", params: { id: "ad_1" } },
  { name: "read the global activity form", route: "app/api/admin/activity-form/route.ts", method: "GET" },
  { name: "rewrite the global activity form", route: "app/api/admin/activity-form/route.ts", method: "PATCH", body: { title: "attacker" } },
];

describe("tenant isolation — Organization A must not reach Organization B", () => {
  for (const c of ORG_B_RESOURCES) {
    for (const actor of [...ORG_A_ACTORS, ORPHAN]) {
      test(`${actor} cannot ${c.name}`, async () => assertDenied(actor, c, c.name));
    }
  }
});

describe("privilege escalation — organization roles must not reach platform-global config", () => {
  for (const c of GLOBAL_CONFIG) {
    for (const actor of [...ORG_A_ACTORS, ORPHAN]) {
      test(`${actor} cannot ${c.name}`, async () => assertDenied(actor, c, c.name));
    }
  }
});

describe("baseline — unauthenticated and non-portal roles are refused", () => {
  const sample = [...ORG_B_RESOURCES.slice(0, 6), ...GLOBAL_CONFIG.slice(0, 4)];
  for (const c of sample) {
    for (const actor of ["anonymous", "customer", "staffA", "gateA"]) {
      test(`${actor} cannot ${c.name}`, async () => assertDenied(actor, c, c.name));
    }
  }
});

describe("platform-admin-only surfaces stay closed to partners", () => {
  const cases = [
    { name: "list every organization", route: "app/api/organizations/route.ts", method: "GET" },
    { name: "read another organization's profile", route: "app/api/organizations/[id]/route.ts", method: "GET", params: { id: IDS.orgB } },
    { name: "suspend another organization", route: "app/api/organizations/[id]/status/route.ts", method: "POST", params: { id: IDS.orgB }, body: { status: "SUSPENDED" } },
    { name: "approve an event", route: "app/api/campaigns/[id]/approval/route.ts", method: "POST", params: { id: IDS.campB }, body: { action: "APPROVE" } },
    { name: "read platform-wide customer master data", route: "app/api/admin/master-data/customers/route.ts", method: "GET" },
    { name: "read platform-wide booking master data", route: "app/api/admin/master-data/bookings/route.ts", method: "GET" },
  ];
  for (const c of cases) {
    for (const actor of [...ORG_A_ACTORS, ORPHAN, "anonymous", "customer"]) {
      test(`${actor} cannot ${c.name}`, async () => assertDenied(actor, c, c.name));
    }
  }
});

describe("correctly-scoped routes stay correctly scoped (no over-tightening)", () => {
  const scoped = [
    { name: "campaign detail", route: "app/api/campaigns/[id]/route.ts", method: "GET", params: { id: IDS.campB } },
    { name: "campaign analytics", route: "app/api/campaigns/[id]/analytics/route.ts", method: "GET", params: { id: IDS.campB } },
    { name: "ticket types", route: "app/api/campaigns/[id]/ticket-types/route.ts", method: "GET", params: { id: IDS.campB } },
    { name: "coupons", route: "app/api/campaigns/[id]/coupons/route.ts", method: "GET", params: { id: IDS.campB } },
    { name: "gates", route: "app/api/campaigns/[id]/gates/route.ts", method: "GET", params: { id: IDS.campB } },
  ];
  for (const c of scoped) {
    test(`partnerA is refused ${c.name} for another org (regression guard)`, async () => assertDenied("partnerA", c, c.name));
  }

  test("a platform admin can still read the dashboard", async () => {
    const r = await probe({ route: "app/api/dashboard/stats/route.ts", method: "GET", actor: "platformAdmin" });
    assert.equal(r.status, 200);
  });

  test("a partner's dashboard is scoped to its own organization", async () => {
    const r = await probe({ route: "app/api/dashboard/stats/route.ts", method: "GET", actor: "partnerA" });
    assert.equal(r.status, 200);
    assert.equal(r.body.scope, "partner");
  });
});
