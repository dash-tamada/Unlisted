# FotoOwl photo search

Upload photos and manage galleries in FotoOwl. The website sends a consenting ticket holder's saved profile photo and reads that search's matched images. It does not upload the event photo library.

## Configuration

Set `FOTOOWL_API_KEY` in the ignored `.env.local` file for local development, and separately in the hosting provider's server environment before deployment. Never prefix it with `NEXT_PUBLIC_`, commit its value, or paste it into an admin field. `FOTOOWL_API_BASE_URL` defaults to `https://api.fotoowl.ai` and must use HTTPS.

The production environment also needs the existing database and customer-auth configuration, plus the existing Upstash rate limiter. New FotoOwl calls pause if Redis is missing or unavailable in production, so metered usage cannot become unlimited. Local development can run without Redis. Unique database claims prevent concurrent searches for the same ticket, and failed searches have a 60-second cooldown and five-attempt cap even without Redis.

## Connect an event

1. Create an event in Get Out and save its start time. This creates its FotoOwl gallery and stores the returned gallery ID automatically. A name-only draft waits for Details to be saved. Existing events can use **Photos > Create & connect gallery**, or choose an existing gallery.
2. Alternatively, create the gallery in FotoOwl. **Admin > Events > Sync FotoOwl now** imports it as an unpublished Get Out draft with the gallery ID already connected. Complete ticketing and confirm the start/end times before publishing; FotoOwl supplies calendar dates without event times. Imported drafts belong to the platform until an admin assigns their organisation.
3. Upload/index and publish the gallery in FotoOwl. Use **Open connected gallery** in the event's Photos tab to reach the correct gallery directly. An event end time is required before photo search can open.
4. Ticket holders open **Find your pics** using the camera button, sign in with their booking phone number and accept the consent text. Their saved profile photo is used as the face-search image. If it is missing, they are directed to **My account** to add it. Non-buyers see a ticket-required popup before any photo is sent.
5. Their saved search can be reopened and paginated. Empty results invite the user to check again as photos are uploaded. Results are cached for two minutes to reduce repeated API reads.

Only a platform administrator can link galleries: this API key has access to the whole FotoOwl account, so a partner must not be able to choose another organiser's gallery. Partners can view their event's current connection.

## Event sync setup and behavior

- Apply migrations `20260910160000_fotoowl_event_sync` and `20260910163000_fotoowl_creation_keys` before running the new application. They add sync status, a unique gallery-ID constraint, an import ledger, saved creation keys and a durable pagination/lease record. Existing connections are backfilled; existing unlinked events are not bulk-exported automatically.
- Configure `CRON_SECRET` in Vercel along with `FOTOOWL_API_KEY`. The cron route fails closed if the secret is absent. `vercel.json` schedules `/api/cron/fotoowl-sync` every five minutes in production; this frequency requires a suitable Vercel plan. Localhost/preview do not run the production scheduler; use the admin sync button there.
- Each run processes up to five inbound galleries and two queued outbound events, then saves its cursor. Large accounts may need multiple scheduled runs or clicks. A database lease prevents overlapping import runs, and a database claim prevents overlapping creates for one event.
- New native events queue creation after their start time is saved. The local event remains saved if FotoOwl fails. An ambiguous create result is marked for review and is not blindly retried. FotoOwl requires a 4/6-digit gallery key, despite its OpenAPI string examples. A unique six-digit key is saved before creation; recovery verifies that key together with the originally submitted name and date. Titles alone never establish identity. The Photos panel shows errors and allows manual linking.
- Each FotoOwl ID is connected to at most one Get Out event. The import ledger preserves handled IDs after disconnecting or deleting an event, so polling does not undo those actions. Same-name events remain separate until explicitly connected; sync never merges ticket holders based on a name.
- This sync covers **creation and ID linking**. It does not propagate later edits, cancellations, deletions or publishing between platforms; the supplied API has no event-update/delete/webhook contract. It never creates tickets, sends messages or publishes imported drafts. Photo reads use the connected gallery and the attendee's saved search; no event photos are copied into Get Out storage.

## Access and data

- A confirmed native ticket on a PAID order is required. The order must belong to the logged-in customer or their verified booking mobile. A registration alone, a void ticket, or a cancelled/unpaid order does not grant access.
- The access window starts at the stored event end time and ends exactly 15 days later. Missing dates, unpublished/deleted/cancelled events and unlinked galleries are refused on the server.
- The server reads the signed-in customer's saved profile URL, allows only their own folder on Vercel Blob, and validates bounded JPG/PNG downloads without redirects. The client cannot supply another face or arbitrary download URL. Profile photos remain saved in the account as before; face search does not store another copy. Names, phone numbers and email addresses are not sent to FotoOwl.
- `FaceConsent` stores the versioned consent wording and withdrawal date. Existing `FaceMatch` rows store provider request identifiers, the customer/gallery binding and short-lived result pages. These tables and `Campaign.fotoowlEventId` are already part of the baseline migration; no new schema migration is required.
- Changing/disabling the gallery clears this event's saved search references. Account withdrawal clears the customer's saved searches and prevents returning previous matches.
- The supplied OpenAPI contract exposes no face-request deletion endpoint. Withdrawal here does not delete data at FotoOwl; the user is directed to the organiser for that request. Likewise, the 15-day rule gates website/API access, not previously downloaded files or provider-issued image URLs. Set gallery expiry and arrange provider retention accordingly.
- A server interruption after sending a search but before saving its response can leave a pending record. It is deliberately not automatically retried because the provider offers no documented idempotency key. The organiser should investigate before resetting it.
- Live API compatibility: creation currently returns only `request_id` and `request_key`; an omitted `event_id` is accepted after verifying/submitting the selected gallery. Photo reads include the gallery share key, guest request credentials and the explicit `photos_with_request_id` filter. The admin `image_count` can remain zero while the filtered photo endpoint returns results, so it must not gate results or pagination. A September 10 pilot comparison returned six photos for the saved request and zero for a nonexistent face filter; the earlier assumption that six results meant an ignored filter was incorrect. Reads still verify that the request belongs to the event and is approved, and reject photos from another event. Approval verification scans at most ten event-scoped pages of 100 requests (newest first); an unverified request fails closed. An exact request lookup is needed before expanding to large events.

## Verification and go-live

For the organiser-requested pilot, Sports Fest (`A9VAZB`) is linked to FotoOwl gallery `357865`. `eventPhotoAccessWindow` temporarily permits this exact pair from September 10 until September 12, 2026 at 00:00 IST, then automatically restores the normal 15-day rule. Ticket ownership and consent are still required. The original event dates are unchanged. Remove the expired pilot branch after testing.

Run `npm run test:fotoowl`, `npm run lint`, and `npx tsc --noEmit`. The FotoOwl tests use fake credentials, a mocked provider and the existing test database double; they never submit a real face.

The automated tests mock FotoOwl. Live checks on September 10 also verified both directions: existing Get Out event `test 2` (`7W2WGR`) created and connected gallery `357931`; FotoOwl gallery `Sport` (`354057`) imported as draft `KRYGKC`, and a repeated sync created no duplicates. Sports Fest's saved search still returned six photos through the local API. New galleries need photos, indexing and publishing before they can return face matches.

Before pushing/deploying, set the API key in the deployment environment, confirm the gallery mapping and perform the pilot search. Local configuration does not automatically update Vercel.
