# Security & authorization regression suite

Deterministic tests that execute the **real** API route handlers and the real
guard chain (`lib/require-admin.ts`, `lib/permissions.ts`, `lib/staff-auth.ts`,
`lib/customer-auth.ts`) against fixed fixtures. No database, no dev server, no
network — a full run takes ~2 seconds.

## Running

```bash
npm run test:security
```

which expands to:

```bash
NEXTAUTH_SECRET=test-secret NEXTAUTH_URL=http://localhost:3000 \
node --require ./tests/support/register.cjs --import tsx \
  --test --test-timeout=15000 \
  tests/authentication.test.ts tests/authorization.test.ts
```

Use Node's built-in test runner (`node --test`), NOT `tsx tests/run.ts`.
Under a single `tsx` process one executed route handler leaves an open handle
(a timer) that keeps the event loop alive, so `node:test`'s auto-run never
flushes its summary and the command appears to hang with empty output.
`node --test` manages each file's lifecycle and exits cleanly; `--test-timeout`
also makes any genuinely hanging test fail fast instead of blocking the run.
(`tests/run.ts` is kept only as a manifest of the test files.)

## How it works

`tests/support/register.cjs` is loaded before anything else and pre-seeds
`require.cache` for two modules:

| Module | Replaced with | Why |
| --- | --- | --- |
| `@prisma/client` | `tests/support/fake-prisma.ts` | An in-memory store, so `lib/prisma.ts` runs **unchanged** and no Prisma engine or database is needed. |
| `next/headers` | `tests/support/next-headers.js` | Serves `globalThis.__QA_COOKIES`, so `cookies()` works outside a Next request context. |

**No application source is modified.** Routes are imported and called directly
with a real `NextRequest`, so anything the handler does — guards, capability
checks, organization scoping — really runs.

`tests/support/seed.ts` builds the fixture world: two organizations (A and B),
one campaign each plus a platform-owned one, a paid order and a registration
under Organization B, and one actor per role:

| Actor | Role | Organization |
| --- | --- | --- |
| `anonymous` | — | — |
| `customer` | storefront Customer | — |
| `platformAdmin` | `Customer.isAdmin` | — |
| `adminMobile` | StaffUser `ADMIN` | none (platform) |
| `partnerA` | `EVENT_PARTNER` | A |
| `partnerAdminA` | `PARTNER_ADMIN` | A |
| `staffA` | `STAFF` (no permissions) | A |
| `gateA` | `GATE_STAFF` | A |
| `orphanPartner` | `PARTNER_ADMIN` | **null** (organization row deleted) |

## What the suites assert

- **`authorization.test.ts`** — every Organization-A actor must be refused
  (401/403) on every Organization-B resource and on all platform-global
  configuration. Also asserts the correctly-scoped routes stay scoped, so a
  future refactor can't silently loosen them.
- **`authentication.test.ts`** — token tampering, subject swapping, expiry,
  the insecure fallback secret, deleted subjects, malformed/oversized cookies,
  and cookie-slot confusion between the staff and customer session tracks.

Tests named `KNOWN:` document current behaviour that is deliberately not yet
changed; they pass today and should be flipped when the behaviour is fixed.

## Adding a case

Add an entry to the arrays in `authorization.test.ts`. Any route reachable by
`import()` works; if the fake Prisma layer doesn't understand a query shape it
throws `UNSUPPORTED_QUERY`, which surfaces as a 500 — that still proves the
request got **past** the authorization guard, which is what these tests assert.
