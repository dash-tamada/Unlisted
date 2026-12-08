# Get Out — Public Storefront Build: Implementation Handoff

This documents what was actually built into the codebase (`Get Out-Asbl`, Next.js 14 App Router + TypeScript + Prisma/Supabase) in this session, replacing the earlier admin-only, link/QR-sharing model with a full public storefront, self-service registration + approval workflow, and phone-based customer/admin accounts.

## Setup required before this runs

This sandbox has no network access to Supabase or Prisma's binary CDN, so none of this could be migrated or type-checked against a live database here. Before running locally:

1. `npx prisma generate` — regenerates the Prisma Client against the updated `prisma/schema.prisma` (new `Advertisement` and `Customer` models, new fields on `Campaign` and `EventRegistration`). `tsc --noEmit` was run in the sandbox and came back clean except for the exact set of errors caused by the stale pre-existing generated client (missing `prisma.advertisement`, `prisma.customer`, `category`, `venue`, `corporateEmail`, etc.) — all resolve once this is run.
2. `npx prisma migrate dev` — applies `prisma/migrations/20260724190000_add_storefront_customer_advertisement/migration.sql` (hand-written, matching the project's existing migration style since this sandbox can't reach the DB to autogenerate one).
3. Add to `.env`: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` (see `.env.example` for where to get these). Without these, registration approval still works — the ticket email just fails silently (logged, not blocking) and the participant still sees their QR in-app via the success page.
4. Firebase phone auth (already configured for quiz/wheel/event registration) is reused as-is for the new storefront customer login — no new Firebase setup needed.

## What was built

### 1. Public storefront homepage (`/`)

Previously `app/page.tsx` just redirected to `/admin/login` — there was no public homepage at all. It's now a BookMyShow-style storefront: cream background (`#F3ECDF`), orange-to-red gradient sticky header (`#F0713F` → `#E2502E`), a faint repeating logo watermark (`components/public/BrandBackdrop.tsx`) across the top.

- `components/public/StorefrontHeader.tsx` — logo, live search (filters by name/organizer/subtitle client-side), a static "Hyderabad" location badge, and a profile icon that opens `LoginModal` when signed out or a dropdown (last 2 digits, Admin Panel link if applicable, Sign out) when signed in.
- `app/api/public/campaigns/route.ts` — splits all `LIVE` campaigns into `featured` (no `endDate`, or one in the future) and `past` (an `endDate` that's passed), for the homepage's two rows.
- `components/public/EventRow.tsx` — horizontally scrolling row with a "See All" toggle that expands into a wrapped grid in place (no dedicated route yet — see Known Gaps).
- `components/public/EventCard.tsx` — full event name, category pill (color hashed from the category text), wishlist heart (persisted to `localStorage`, no account needed), white date badge on the image, calendar-icon date line, pin-icon venue line.

### 2. Admin-managed ad carousel

- `Advertisement` model (`imageUrl`, `linkUrl`, `title`, `order`, `active`).
- `app/admin/(shell)/advertisements/page.tsx` — upload a banner + optional link + internal label, toggle active, reorder up/down, delete. Linked from the admin sidebar (`components/admin/AdminShell.tsx`).
- `app/api/advertisements/*` (admin CRUD + reorder), `app/api/public/advertisements` (public, active-only, ordered).
- `components/public/AdCarousel.tsx` — rounded corners, arrows, dots, 5s autoplay that pauses on hover, click-through opens in a new tab, renders nothing if no ads are active.

### 3. Event details → registration → approval → ticket flow

This replaces "admin shares the link/QR directly":

- `app/campaign/[code]/event/page.tsx` — new details page (banner, name, dates, venue, description, Register button) shown before the registration form.
- `app/campaign/[code]/event/register/page.tsx` — now also collects a **corporate email** (personal Gmail/Yahoo/Outlook/etc. rejected — see `lib/email-domains.ts`) and a **LinkedIn profile URL** (regex-validated), both mandatory, alongside the existing name/mobile/OTP flow.
- Every registration is created with `status: "PENDING"` (new default). Lifecycle is now `PENDING → APPROVED → CHECKED_IN`, with an optional `PENDING → REJECTED` branch (previously it was just `REGISTERED → CHECKED_IN`).
- **Approval**: `app/api/campaigns/[id]/registrations/[registrationId]/route.ts` (admin) and `app/api/staff/campaigns/[id]/registrations/[registrationId]/route.ts` (assigned staff) both call the shared `lib/registration-approval.ts`, which flips status and — on approval — emails the ticket via Brevo (`lib/brevo.ts`, inline QR + code, best-effort/non-blocking).
- The admin Registrations tab (`components/admin/EventRegistrationPanel.tsx`) now shows Approve/Reject buttons per pending row and a 4-state status badge. A new staff page (`app/staff/(shell)/[campaignId]/registrations/page.tsx`) gives assigned staff the same approve/reject controls.
- The QR/code is withheld everywhere until `APPROVED`/`CHECKED_IN`: `app/api/public/event-registrations/[id]/qrcode/route.ts` now 403s otherwise, and a new `app/api/public/event-registrations/[id]/route.ts` status endpoint only discloses `uniqueCode` once approved.
- `app/campaign/[code]/event/success/page.tsx` now polls that status endpoint every 4s and renders one of: waitlisted (`PENDING`), approved/checked-in (QR + code + download), or rejected — instead of assuming an instant ticket.
- `app/api/staff/campaigns/[id]/checkin/route.ts` now only flips `APPROVED → CHECKED_IN` (it incorrectly checked for the now-removed `REGISTERED` status before), with explicit messages for scanning a still-pending or rejected code.

### 4. Storefront customer accounts (phone-OTP login)

- New `Customer` model — identity is just a Firebase-verified mobile number, no password.
- `components/public/LoginModal.tsx` — phone entry → OTP entry, reusing the same Firebase phone-auth flow as event registration.
- `lib/customer-auth.ts` — signed, httpOnly `customer_session` cookie (30-day expiry, HMAC-signed), mirroring the existing `lib/staff-auth.ts` pattern exactly (same reasoning: Edge runtime can't verify it, so it's checked in route handlers / layouts, not middleware).
- `app/api/public/auth/{login,logout,me}` — login upserts a `Customer` from the verified phone number, `me` reports signed-in state + last-2-digits + `isAdmin` for the header.

### 5. Phone-number-based admin access

- `Customer.isAdmin` (boolean, default `false`, no UI toggle anywhere — deliberately only settable via direct DB access or the migration/seed script, so a compromised/guessed phone number can't self-escalate).
- `+919948745014` is seeded as admin both in the migration (`INSERT ... ON CONFLICT`) and in `prisma/seed.ts` (`seedPhoneAdmin()`), so either `prisma migrate deploy` or `npm run seed` alone grants it.
- `lib/require-admin.ts` now accepts either a normal NextAuth session **or** a signed-in `Customer` flagged `isAdmin`.
- `middleware.ts` was deleted (Edge runtime can't run `crypto.createHmac` to verify the customer cookie) — `/admin` protection moved into `app/admin/(shell)/layout.tsx`, matching the page-level-guard pattern `app/staff/(shell)/layout.tsx` already used for the same reason.
- Signed-in phone-admins see an "Admin Panel" link in their storefront header dropdown.

## Data model changes (`prisma/schema.prisma`)

New models: `Advertisement`, `Customer`. Changed:

- `Campaign`: added `category`, `venue` (both optional strings, editable in the wizard's Content step).
- `EventRegistration`: added `corporateEmail`, `linkedinUrl`, `approvedAt`, `approvedByStaffId`/`approvedByStaff`/`approvedByName`; `status` default changed `"REGISTERED"` → `"PENDING"`; added `[campaignId, status]` index. Existing rows are migrated `REGISTERED → APPROVED` (they'd already been handed a ticket under the old flow, so they're treated as pre-approved rather than retroactively hidden).
- `Customer`: `isAdmin`.
- `StaffUser`: added the `approvedRegs` back-relation (a second FK from `EventRegistration`, alongside the existing check-in one).

## Known gaps / possible next steps

Not built in this pass (flagged, not started):

- "See All" still expands in place rather than linking to a dedicated `/events` page.
- Event date/time is still date-only on the card (`Campaign` has no time-of-day field yet).
- Wishlist hearts are still local-only (per-browser via `localStorage`), not tied to a signed-in `Customer` account.
- `Customer` still isn't linked to `EventRegistration` — no "My Tickets" page showing a signed-in customer's past registrations.

## New API surface (non-exhaustive)

`/api/advertisements`, `/api/advertisements/[id]`, `/api/advertisements/reorder`, `/api/public/advertisements`, `/api/public/campaigns`, `/api/public/auth/{login,logout,me}`, `/api/public/event-registrations/[id]`, `/api/campaigns/[id]/registrations/[registrationId]`, `/api/staff/campaigns/[id]/registrations`, `/api/staff/campaigns/[id]/registrations/[registrationId]`.
