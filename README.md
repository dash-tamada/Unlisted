# UNLISTEDD — Event & Experience Platform

> *Few Know. Fewer Enter.*

Branding follows the UNLISTEDD Brand Book: burgundy `#521B2D` primary with antique gold `#B79663`, warm ivory `#F6F0E9` and soft rose `#D8C2C5`; Pressio (stand-in: Saira Condensed) for titles and Montserrat for text. Logo artwork lives in `components/brand/UnlisteddLogo.tsx` (inline SVG) and `public/brand/`.

A production-ready campaign management platform for marketing campaigns, exhibitions, product launches,
activations, roadshows, and brand engagement — with a secure admin panel and a QR-code-driven public
campaign experience (starting screen → landing screen → registration → quiz → animated result).

## Tech Stack

- **Framework:** Next.js 14 (App Router), TypeScript, React 18
- **Database / ORM:** Supabase (Postgres) via Prisma
- **Auth:** NextAuth.js (credentials provider, bcrypt-hashed passwords, JWT sessions)
- **Styling:** Tailwind CSS + Framer Motion (premium, animated, no generic dashboard templates)
- **Files:** Vercel Blob (campaign media storage), xlsx (quiz upload/export), qrcode (QR generation)

## Getting Started

Requires Node.js 18.18+, a Supabase project, and an internet connection for the first install (Prisma
downloads its query engine, and Next.js downloads the Inter/Manrope fonts from Google Fonts at build time).

1. Create a project at [supabase.com](https://supabase.com) (or use an existing one).
2. In the dashboard, go to **Project Settings → Database → Connection string**, and copy both the
   **Transaction** (pooled, port 6543) and **Session**/direct (port 5432) connection strings.
3. Fill those into `DATABASE_URL` and `DIRECT_URL` respectively in `.env` (see `.env.example` for the exact
   format, including the required `?pgbouncer=true` on `DATABASE_URL`).

```bash
npm install                # installs deps and runs `prisma generate`
cp .env.example .env       # then paste in your Supabase connection strings + other values
npx prisma migrate dev --name init   # creates tables in your Supabase database
npm run seed                # creates the default admin account
npm run dev                 # http://localhost:3000
```

Default admin login (from `.env` / `prisma/seed.ts`):

- **Email:** `admin@company.com`
- **Password:** `Admin@12345`

Change this immediately in a real deployment — either update `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`
before seeding, or add a "change password" flow before going live.

## Environment Variables

See `.env.example`. Key values:

- `DATABASE_URL` — Supabase pooled Postgres connection string (runtime queries).
- `DIRECT_URL` — Supabase direct Postgres connection string (migrations only).
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob token for storing uploaded campaign media. Auto-injected on Vercel once a Blob store is linked to the project; needed manually for local dev.
- `NEXTAUTH_SECRET` — long random string, required for session signing.
- `NEXT_PUBLIC_BASE_URL` — the public domain used to build campaign URLs and QR codes (e.g. `https://campaign.yourdomain.com`).

## Project Structure

```
app/
  admin/login/                    Admin login (public)
  admin/(shell)/dashboard/        Stats, quick actions, recent campaigns
  admin/(shell)/campaigns/        Campaign list, wizard (new/edit), results
  campaign/[code]/                Public flow: start → landing → register → quiz → result
  api/campaigns/...               Admin CRUD, media/question upload, go-live, QR, exports
  api/public/campaigns/[code]/... Public registration, quiz, submit, result
components/
  ui/                             Design system primitives (Button, Card, Toggle, Modal, StatCard...)
  admin/                          Admin-only composite components
  campaign-wizard/                The guided campaign creation/edit wizard
  public/                         Public campaign experience components
lib/                              Prisma client, auth, validators, Excel parsing, QR, export, uploads
prisma/                           Schema + seed script
```

## Feature Notes

- **Campaigns** have two states, Draft and Live, controlled by a Go Live toggle. Turning it on generates
  a unique 6-character code, public URL, and QR code; turning it off immediately disables public access
  while preserving all participant data and results.
- **Media isolation:** uploaded start/landing media and background music are stored in Vercel Blob under
  `campaigns/<campaignId>/`, and quiz questions are stored linked only to their campaign — nothing is shared
  across campaigns. Deleting a campaign also deletes its blobs.
- **Quiz upload** accepts `.xlsx`/`.csv` with columns `Question | Option A | Option B | Option C | Option D | Correct Option`,
  validates structure and surfaces row-level errors, and supports unlimited questions. A sample template is
  downloadable from the wizard and from `/api/templates/quiz-sample`.
- **Registration** enforces the `+91XXXXXXXXXX` format (exactly 10 digits, numbers only) and blocks a second
  attempt from the same mobile number on the same campaign, while allowing that number to participate in
  other campaigns.
- **Anti-cheat:** the quiz attempt is created server-side at registration and tracked via an httpOnly
  cookie; the submit endpoint is idempotent and rejects further changes once an attempt is marked
  `SUBMITTED`, and the quiz page redirects straight to the result page if it detects an already-submitted
  attempt (blocking reattempts and refresh-based resubmission).
- **Results & rankings:** search by name/mobile, filter by date/highest/lowest score, sort by latest/oldest/
  highest, and export to Excel or CSV. Rankings break ties by earliest submission time and support Top 10,
  Top 50, and the complete leaderboard.

## Deploying to Production (Vercel)

1. Point `DATABASE_URL` / `DIRECT_URL` at your production Supabase project and run `npx prisma migrate deploy`
   (or `npx prisma migrate dev` from local while pointed at the same database).
2. In the Vercel project → Storage, create (or connect) a Blob store — this automatically sets
   `BLOB_READ_WRITE_TOKEN` for you, no manual copying needed in production.
3. Set the rest of the environment variables from `.env.example` in Vercel → Settings → Environment
   Variables — especially `NEXT_PUBLIC_BASE_URL` and `NEXTAUTH_URL`, both of which must be your real
   `https://your-app.vercel.app` (or custom) domain, not `localhost`. `NEXT_PUBLIC_BASE_URL` is embedded in
   every QR code, so it needs to be correct before you generate/print any.
4. Vercel serves over HTTPS by default, which is required for camera-based QR scanning flows and secure
   cookies in production — nothing extra to configure there.
# Get-Out-Asbl
