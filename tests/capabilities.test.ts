import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { probe } from "./support/probe";
import { IDS } from "./support/seed";

/**
 * Round-2 QA audit regression suite (R2-01, R2-02): capability enforcement
 * WITHIN an organization, as opposed to tests/authorization.test.ts's
 * cross-organization tenant boundary. gateA is seeded with only
 * SCAN_TICKETS + MANAGE_CHECKIN (see lib/permissions-constants.ts's
 * ROLE_CAPABILITIES.GATE_STAFF) — it must never see attendee PII or
 * revenue for its OWN organization's resources.
 *
 * Run: npm run test:security
 */

describe("R2-01: registration-form submissions require VIEW_ATTENDEES/EXPORT_DATA", () => {
  test("gate staff cannot read its own org's submissions", async () => {
    const r = await probe({
      route: "app/api/admin/registration-forms/[id]/submissions/route.ts",
      method: "GET",
      params: { id: IDS.formA },
      actor: "gateA",
    });
    assert.equal(r.status, 403);
  });

  test("gate staff cannot export its own org's submissions", async () => {
    const r = await probe({
      route: "app/api/admin/registration-forms/[id]/submissions/route.ts",
      method: "GET",
      params: { id: IDS.formA },
      url: "http://localhost:3000/api/test?export=csv",
      actor: "gateA",
    });
    assert.equal(r.status, 403);
  });

  test("gate staff cannot list its own org's registration forms", async () => {
    const r = await probe({
      route: "app/api/admin/registration-forms/route.ts",
      method: "GET",
      actor: "gateA",
    });
    assert.equal(r.status, 403);
  });

  test("a partner admin (who does hold VIEW_ATTENDEES) can still read submissions", async () => {
    const r = await probe({
      route: "app/api/admin/registration-forms/[id]/submissions/route.ts",
      method: "GET",
      params: { id: IDS.formA },
      actor: "partnerAdminA",
    });
    assert.equal(r.status, 200);
  });
});

describe("R2-02: dashboard revenue requires VIEW_ANALYTICS", () => {
  test("gate staff gets event counts but not revenue/sales", async () => {
    const r = await probe({
      route: "app/api/dashboard/stats/route.ts",
      method: "GET",
      actor: "gateA",
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.revenue, undefined, "revenue block must be omitted for an actor without VIEW_ANALYTICS");
    assert.equal(r.body.sales, undefined, "sales block must be omitted for an actor without VIEW_ANALYTICS");
    assert.equal(r.body.totals.totalRevenue, undefined, "totals.totalRevenue must be omitted");
    assert.ok(typeof r.body.totals.totalEvents === "number", "event counts should still be present for shell navigation");
  });

  test("a partner admin (who does hold VIEW_ANALYTICS) still sees revenue", async () => {
    const r = await probe({
      route: "app/api/dashboard/stats/route.ts",
      method: "GET",
      actor: "partnerAdminA",
    });
    assert.equal(r.status, 200);
    assert.ok(r.body.revenue, "revenue block should be present for an actor with VIEW_ANALYTICS");
  });
});
