# WhatsApp templates to submit in Pinnacle (Meta approval required)

Eight templates power this feature set — two for the "Feedback & Messages" admin tab, one for the automatic 24-hour/1-hour event reminder, two for the "Cancel & Reschedule" admin tab (event cancellation and event reschedule), one for the "Campaign" admin section (contact-list broadcast), and two for event registration (admin bulk-registration invites, and self-registration confirmation). None can send until you create it in your Pinnacle dashboard and Meta approves it — this is a manual step outside of the code (usually minutes, sometimes up to ~24h). Submit under **Category: Utility**, not Marketing, for every one of these except sections 2 and 6 — a Marketing-category template can legally only be sent to someone who has opted in to marketing messages, while these are being sent to people who bought a ticket (a transactional relationship), which is exactly what Utility is for. Sections 2 and 6 are the two exceptions in practice: both were written to try for Utility, and both ended up approved as Marketing anyway on Meta's own review (Custom message: after three attempts; Campaign broadcast: on first submission, Template ID 3749670, approved 08-09-2026). The customer has accepted Marketing category for both.

All eight are laid out below field-by-field, matching your Pinnacle "WhatsApp Template Form" exactly (Template name → Category → Type of utility template → Language, then Header → Body → Placeholders, then Footer → Buttons, then Sample content → Advanced settings).

Until a template is approved, its send will fail — the admin panel already reports this as "0 sent, all failed" rather than crashing, so you'll know immediately if a template still isn't live. And once approved: use the exact text below, character for character — a template Meta approved with different wording than what the code actually sends will get every real send rejected at delivery time, even though the variable count matches.

---

## 1. Feedback form invite

| Field | Value |
|---|---|
| **Template name** | `event_feedback_invite` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:** leave as **None** — this one doesn't need a heading, the body says it all.

**Body:**
```
Hi {{1}}, thanks for being part of {{2}}! We'd love to hear what you thought — please share your feedback here: {{3}}. Thanks so much!
```
(the link `{{3}}` used to be the very last thing in the message — Meta rejects a template that starts or ends with a bare variable, so "Thanks so much!" now anchors the end)

**Footer:** leave blank.

**Buttons:** leave as none — the link is plain text inside the body, which Meta allows as long as it isn't the *only* content in the message.

**Sample content** (Meta requires an example for every placeholder before it'll accept the submission):
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `https://getout.live/feedback/8XK29D`

**Advanced settings:** default validity is fine (Utility = 12 hours) — no need to set a custom one unless you want the invite link to expire sooner.

**Variable mapping** (already wired in the code — nothing to change here, just for reference):
1. Buyer's name
2. Event name
3. The feedback form link (`https://getout.live/feedback/<event code>`)

**Naming:** the code's default template name is `event_feedback_invite` — if you (or Pinnacle) end up creating it under a different name, such as `feedback_form_invite`, either rename it in Pinnacle to match exactly, or set the env var `PINNACLE_TPL_FEEDBACK_INVITE` to whatever name you actually used (e.g. `PINNACLE_TPL_FEEDBACK_INVITE=feedback_form_invite`). Either works — no code change needed — but the two names do need to match one way or the other, or every send will fail with "template not found."

---

## 2. Custom message

This is the one you asked me to redesign — it now has a Header (the event name) and greets the buyer by name in the body, rather than being a single bare placeholder, both because it reads better and because Meta is more likely to reject a template that's *only* one variable with no surrounding text (looks indistinguishable from a spam pass-through to a reviewer).

**Category history, resolved:** three earlier names (`event_custom_message`, `event_update_message`, `event_ticket_update`) were all auto-reclassified by Meta to Marketing on approval regardless of the category submitted — a free-text "admin types anything" body reads as marketing-shaped to their reviewers no matter the wording around it. Rather than keep fighting that, the customer has accepted Marketing category for this feature. Marketing-category sends are subject to Meta's per-recipient "healthy ecosystem engagement" pacing (error 131049 in Pinnacle's API Message Report) — Meta can and does silently withhold delivery to some recipients even after accepting the send — this is expected behavior for this template, not a bug, and it's independent of anything in this codebase. Cost for these sends is still tracked (see `lib/whatsapp-billing.ts`) regardless of whether Meta actually delivers.

**Current template: `event_organizer_update`** (the fourth name — submitted directly as Marketing this time, approved 08-09-2026 with no resubmission dance needed to get *approved*). Same Header/Body as `event_ticket_update` before it, plus one addition: a "Stop promotions" quick-reply opt-out button, which Pinnacle's own template form recommends for Marketing templates specifically to reduce blocks and improve quality rating.

**Correction (09-09-2026):** this section previously claimed the opt-out button "worked" / fixed delivery for this template. That was never actually verified against Pinnacle's own Message Report, and it was wrong — checking the report directly (while debugging section 6's identical symptom) shows `event_organizer_update` (Template ID 3748394) has also been failing with **error 131049** on every send tried, same as `event_ticket_update`, `event_update_message`, and both `event_campaign_broadcast` templates before and after adding an opt-out button. In other words: every Marketing-category template ever sent from this WABA number (`919247915034`) has failed the same way, opt-out button or not, brand-new template or one that's been resubmitted several times. That rules out "this specific template's design" as the cause — see section 6's note for where this investigation currently stands.

| Field | Value |
|---|---|
| **Template name** | `event_organizer_update` |
| **Category** | Marketing |
| **Type of marketing template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Text**
- Header content:
  ```
  Update from {{1}} Team
  ```
  (this is the "Header name" you meant — it renders as a bold heading above the message body; Pinnacle allows exactly one variable here, no more. Note the static "Update from"/"Team" wrapping the variable — Meta rejects a header, or a body, that starts or ends with a bare variable and nothing else, so every placeholder below is anchored by real words on both sides)

**Body:**
```
Hi {{1}}, here is the update:

{{2}}

Thank you,
{{3}} Team
```
(the body's `{{1}}`/`{{2}}`/`{{3}}` are numbered independently from the header's `{{1}}` above — WhatsApp treats each component's placeholders as its own sequence)

**Footer:** `GetOut Live` (static — footers can't carry a variable, and are capped at 60 characters).

**Buttons:** one Quick Reply, text `Stop promotions` — Pinnacle's recommended marketing opt-out button. Not wired to any code path yet (a customer tapping it sends "Stop promotions" back as an inbound message, which Pinnacle/Meta will record as an opt-out signal on their side); if you want the app itself to react to it later, that would need a Pinnacle inbound-webhook handler, which doesn't exist yet.

**Sample content:**
- Header `{{1}}` → `Sunburn Festival 2026`
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `The venue has changed to Hall B, Gate 2.`
- Body `{{3}}` → `GetOut Live`

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code):
- Header `{{1}}` = event name
- Body `{{1}}` = buyer's name, Body `{{2}}` = the message you type in the Custom Message composer, Body `{{3}}` = the organiser (`Campaign.organizerName`, falling back to the event name if that field is empty)

**On the 1,024-character limit:** that's Meta's hard cap on the *entire resolved body*, not just what you type — since this body is now "Hi {name}, {your message}\n\n- {organiser}", the composer caps what you type at 900 characters (not 1,024) to leave room for the greeting and sign-off, however long those names turn out to be.

The code's default template name is now `event_organizer_update` (see `lib/pinnacle-whatsapp.ts#sendPinnacleCustomMessage`) — matching what's created above needs no env var at all. **If `PINNACLE_TPL_CUSTOM_MESSAGE` is actually set in your Vercel environment variables (not just this `.env.example` file), it overrides the code default** — check there and update it to `event_organizer_update` too, or every send will keep going to the old `event_ticket_update` template regardless of this code change.

---

## 3. Event reminder (automatic — 24h and 1h before the event)

This is the new one for the auto-reminder feature: a cron job (see "Scheduling this" below) checks every ticketed event's start date/time and WhatsApps every ticket buyer once when the event is 24 hours away, and again when it's 1 hour away. No admin action sends this — it's the only template in this app nothing here triggers by clicking a button.

Same lessons from the two rejections above are both applied here up front, so this one should clear review on the first try:
- **Header is fully static** — no variable at all, so there's nothing for either "too many variables" or "starts/ends on a variable" to catch.
- **Only 3 body variables**, matching the two templates above that already passed — the "when" information (24h vs 1h, plus the actual date/time) is combined into a single placeholder rather than split into two, specifically to avoid repeating the "too many variables for its length" rejection.

| Field | Value |
|---|---|
| **Template name** | `event_reminder` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Text**
- Header content:
  ```
  Event Reminder
  ```
  (plain static text, no placeholder)

**Body:**
```
Hi {{1}}, this is a quick reminder that {{2}} starts {{3}}. We can't wait to see you there!
```

**Footer:** optional — leave blank, or a short static line like `GetOut Live`.

**Buttons:** none needed.

**Sample content:**
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `in 24 hours (5 September 2026, 6:00 PM)`

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleEventReminder`):
1. Buyer's name
2. Event name
3. `in {24 hours|1 hour} ({event's date and time, IST})` — assembled in code, one placeholder

Once approved, if Pinnacle assigns it a different name, set the env var `PINNACLE_TPL_EVENT_REMINDER` to match.

---

## 4. Event cancelled

Sent once per ticket buyer when the organiser cancels the whole event from the admin "Cancel & Reschedule" tab (every currently-paid booking gets a full refund, no deductions, at the same time this goes out). No button — once the event is off, there's nothing left to tap.

| Field | Value |
|---|---|
| **Template name** | `event_cancelled` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Text**
- Header content:
  ```
  Event Cancelled
  ```
  (plain static text, no placeholder — same "don't give the header anything to fail on" reasoning as `event_reminder`'s header)

**Body:**
```
Hi {{1}}, we're sorry to let you know that {{2}} has been cancelled by the organiser. Your full payment of ₹{{3}} is being refunded to your original payment method with no deductions — no action is needed from you.
```

**Footer:** optional — leave blank, or a short static line like `GetOut Live`.

**Buttons:** none needed.

**Sample content:**
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `2,500.00`

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleEventCancellation`, called from `lib/refunds.ts#cancelEntireEvent`):
1. Buyer's name
2. Event name
3. Refund amount, already formatted as rupees with no ₹ symbol (the template body supplies the ₹ itself)

Once approved, if Pinnacle assigns it a different name, set the env var `PINNACLE_TPL_EVENT_CANCELLED` to match.

---

## 5. Event rescheduled

Sent once per then-paid ticket buyer when the organiser proposes a new date/time (and optionally a new venue) from the admin "Cancel & Reschedule" tab. Unlike the cancellation notice above, this one needs a button — the buyer has a real choice to make (still coming, or cancel for a full refund), and that choice happens on their own ticket page, not in WhatsApp itself.

Same two lessons as `event_reminder` and `event_cancelled` are applied again: fully static header, and the date/venue information is combined into a single body placeholder rather than split across several, keeping this at 3 body variables like every other template that's already passed review.

| Field | Value |
|---|---|
| **Template name** | `event_rescheduled` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Text**
- Header content:
  ```
  Event Rescheduled
  ```
  (plain static text, no placeholder)

**Body:**
```
Hi {{1}}, please note that {{2}} has a new date. {{3}} Please tell us if you're still coming, or cancel for a full refund — no deductions.
```

**Footer:** optional — leave blank, or a short static line like `GetOut Live`.

**Buttons:**
- Button type: **Visit website** → **Dynamic URL**
- Button text: `View & Respond`
- URL (the fixed base Meta locks in at approval time): `https://getout.live/orders/` with the dynamic `{{1}}` suffix appended by the app at send time — this is a *separate* approved base URL from the `/venue/` button on `event_reminder` (Meta only allows one fixed base per template), so it needs its own button setup even though the mechanism is identical.

**Sample content:**
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `New date: 12 October 2026, 7:00 PM. New venue: Phoenix Arena, Hyderabad.`
- Button `{{1}}` → `a1b2c3d4-e5f6-47a8-9b0c-1d2e3f4a5b6c` (a sample order token — any opaque string is fine here, Meta just needs to see the placeholder resolve to something URL-safe)

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleEventRescheduled`, called from `app/api/campaigns/[id]/reschedule/route.ts`):
1. Buyer's name
2. Event name
3. A combined "New date: …. New venue: …." phrase (venue sentence only appears when the venue actually changed)
- Button `{{1}}` = the order's own `publicToken`, landing the buyer straight on their ticket page (`app/orders/[id]/page.tsx`), where the Accept / Decline-and-refund choice actually lives

Once approved, if Pinnacle assigns it a different name, set the env var `PINNACLE_TPL_EVENT_RESCHEDULED` to match.

---

## 6. Campaign broadcast

The admin/Event-Partner "Campaign" section (Admin/Partner → Campaign → Run Campaign) — a broadcast to an uploaded or picked contact list, with an optional image and a "Book Now" button linking to whichever event the sender picks per send.

**Category and delivery, resolved (full history):** this was designed and submitted hoping for Utility — a fixed image+body+button layout with no discount/urgency wording baked in, unlike the free-text Custom Message template in section 2 — but Meta approved the first version, `event_campaign_broadcast` (Template ID 3749670), as **Marketing** anyway (approved 08-09-2026, no resubmission dance needed to get *approved*). That alone wasn't the real problem, though: every single send through it then failed, confirmed via Pinnacle's own API Message Report against two different, unrelated recipient numbers — both came back **Failed, error 131049, "This message was not delivered to maintain healthy ecosystem engagement."** Since it failed for every recipient tried (not just one flagged number), this pointed at the template itself having zero delivery trust/quality history yet, not at pacing on a per-recipient basis.

The first attempted fix, based on section 2's history, was to resubmit with a **"Stop promotions" Quick Reply opt-out button** added (Pinnacle's own form explicitly recommends this for Marketing templates — "Allow customers to request to opt out of all marketing messages. This can help reduce blocks from customers and increase your quality rating"). That produced **`event_campaign_broadcast_2`** (Template ID 3750588) — same Header/Body/"Book Now" button as the first version, submitted directly as Marketing, approved 09-09-2026.

**It didn't work.** A test send through `event_campaign_broadcast_2` failed with the identical error 131049, same as before. Checking Pinnacle's Message Report further at that point revealed the real pattern (see section 2's correction above): **every** Marketing-category template ever sent from this WABA number has failed with 131049 — `event_ticket_update`, `event_update_message`, `event_organizer_update`, both Campaign broadcast templates, opt-out button or not, brand-new template or heavily resubmitted one. This is a whole-number problem (this WABA number's marketing-message health/pacing with Meta), not something any one template's wording, category, or button layout can fix. `lib/pinnacle-whatsapp.ts#sendPinnacleCampaignBroadcast` still points at `event_campaign_broadcast_2` (no reason to believe an older template name would do any better), but **don't expect Campaign broadcast sends to actually deliver until the underlying number-level issue is resolved** — see the note below on what to check next in Meta Business Manager. No code change is needed for any of this — nothing here depends on category, and the opt-out button needs no wiring (a tap just sends "Stop promotions" back as an inbound message, which Meta records as an opt-out on its own side). The Campaign rate is still a flat ₹1/message + 18% GST regardless of category (see `lib/whatsapp-billing.ts#getBroadcastRatePaise`) — unlike Custom Message, there's no Utility/Marketing rate split for this feature unless you want one added.

**Next diagnostic step, not yet done:** check this phone number's own health in Meta Business Manager (business.facebook.com → WhatsApp Manager → Phone Numbers → `+91 92479 15034`) — specifically its **Quality Rating** (Green/Yellow/Red) and **Messaging Limit tier**. A 131049 failure on every single Marketing send, regardless of template, is consistent with Meta's per-number "healthy ecosystem" pacing holding this number's marketing-message volume near zero — which is a number-level trust/reputation state that typically only recovers through real user engagement over time (or a support appeal to Meta), not through any template change on this end.

| Field | Value |
|---|---|
| **Template name** | `event_campaign_broadcast_2` |
| **Category** | Marketing (approved 09-09-2026, Template ID 3750588 — see note above) |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Image**
- No sample image needed at submission beyond whatever Pinnacle's form requires as a placeholder — the real image URL is supplied per send (`lib/pinnacle-whatsapp.ts#sendPinnacleCampaignBroadcast`'s `headerImageUrl`). The compose screen defaults this to the promoted event's own poster image automatically ("for image use event image" — `Campaign.eventBannerUrl`, falling back to `eventDetailBannerUrl`), so in practice almost every send will carry an image; a sender can still upload a different one, or explicitly remove it. If a particular send genuinely has no image (a picked event with neither banner set on it, and no custom upload), the header component is simply omitted from that request — confirm with Pinnacle whether an Image-header template still sends successfully with no header component attached; if not, submit two templates (one Image-header, one no-header) and set `PINNACLE_TPL_CAMPAIGN_BROADCAST` per send from the code, or always attach a default placeholder image when neither source has one.

**Body:**
```
Hi {{1}}, here's something you'll want to see:

{{2}}

Tap the button below to book your spot!
```
(the original draft here was just `Hi {{1}}, {{2}}` — Pinnacle/Meta rejects that outright with "This template has too many variables for its length": almost the entire message was variable content with only "Hi ," as static text, which fails the same length-vs-variable-count ratio check that shaped every other template in this file, e.g. `event_reminder`'s and `event_rescheduled`'s "combine into one placeholder, anchor both ends with real words" pattern. This version keeps the same 2 variables but surrounds them with enough static wrapper text — "here's something you'll want to see:" / "Tap the button below to book your spot!" — to pass that check. If Pinnacle still flags it, add more static text rather than removing a variable — {{2}} genuinely needs to stay free-text since it's the admin/partner's own message.)

**Footer:** optional — leave blank, or a short static line like `GetOut Live`.

**Buttons:**
- Button 1 — **Visit website** → **Dynamic URL**, text `Book Now`. URL (the fixed base Meta locks in at approval time): `https://getout.live/campaign/{{1}}` with the dynamic `{{1}}` suffix filled at send time as `<event code>/event` (e.g. `8XK29D/event`) — resolving to the exact same storefront ticket page URL `lib/slug.ts#eventStorefrontPublicUrl` produces for that event. This is a *separate* approved base URL from the `/venue/` and `/orders/` buttons on other templates (Meta only allows one fixed base per template), so it needs its own button setup.
- Button 2 — **Quick reply**, text `Stop promotions` — Pinnacle's recommended marketing opt-out button (same as section 2's `event_organizer_update`). Not wired to any code path — a customer tapping it sends "Stop promotions" back as an inbound message, which Pinnacle/Meta records as an opt-out signal on their side; a Pinnacle inbound-webhook handler would be needed for the app itself to react to it, which doesn't exist yet. Button ordering matters: Pinnacle's form explicitly lists "URL, Phone, Quick Reply, Quick Reply" as a valid grouping and "URL, Quick Reply, URL" as invalid — the URL button must come before the Quick Reply button, which is the order used here.

**Sample content:**
- Header (image) → any sample JPG/PNG Pinnacle's form accepts
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Tickets are selling fast for Diwali Fest 2026! Tap below to book yours.`
- Button `{{1}}` → `8XK29D/event` (a sample event-code-plus-suffix — any URL-safe string is fine here)

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleCampaignBroadcast`, called from `app/api/admin/broadcasts/route.ts`):
1. The recipient's name from whichever source they came from (upload sheet / past-event buyer / Master Data contact) — falls back to the generic "there" when a contact has no name on file
2. The admin/partner-written message text, typed into the Run Campaign compose screen
- Header (image) = the optional uploaded header image's URL, when one was attached
- Button `{{1}}` = `<promoted event's code>/event`, landing the recipient on that event's real storefront ticket page

Now approved as `event_campaign_broadcast_2` (Template ID 3750588) — the code's default was updated to match via `tpl("PINNACLE_TPL_CAMPAIGN_BROADCAST", "event_campaign_broadcast_2")`. Even so, **set `PINNACLE_TPL_CAMPAIGN_BROADCAST=event_campaign_broadcast_2` explicitly in Vercel's Environment Variables** (Settings → Environment Variables) rather than relying on the code default — this mirrors what turned out to be necessary for `PINNACLE_TPL_CUSTOM_MESSAGE` earlier: a name set in Vercel always takes precedence over the code's fallback. If this env var is currently set to the old `event_campaign_broadcast` (the first, now-abandoned version that failed every send with error 131049), it MUST be updated to `event_campaign_broadcast_2` or every send will keep hitting the broken template regardless of this code change.

---

## 7. Registration invite (admin bulk registration)

The admin-side counterpart of the registration confirmation below (section 8). That one is sent when a guest registers *themselves*, so it reads "Thank you for registering." This one is sent when the organiser registers a guest *on their behalf* (Admin → Campaign → Bulk register guests → on-demand WhatsApp send), so the wording is an invitation instead — the guest never took an action, they're being told they're invited.

Same message mechanics as section 8: the designed Visitor Pass PNG is delivered as the message's own **Image header**, not a link, so it shows directly in the chat.

**Live bug found testing this (26-09-2026), now fixed in code:** the first version of this template put the Google Maps link directly in the body as `Directions: {{5}}`. WhatsApp renders a message that has *both* an image header *and* a bare URL in its body as a single link card — the pass image still shows, but tapping anywhere on the bubble opens the maps link instead of the image viewer, confirmed against a real send to a real phone. The fix: drop the Directions body variable entirely and use a **"Get Directions" button** instead (Meta dynamic-URL button, same mechanism section 3's `event_reminder` already uses) — a template's components can't be edited once Meta approves them, so this needs a fresh submission under a new name, `registration_invite_v2`, rather than editing the already-approved `registration_invite`.

| Field | Value |
|---|---|
| **Template name** | `registration_invite_v2` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Image**
- No sample image needed at submission beyond whatever Pinnacle's form requires as a placeholder — the real Visitor Pass PNG is supplied per send (`lib/pinnacle-whatsapp.ts#sendPinnacleRegistrationInvite`'s `passImageUrl`).

**Body:**
```
Dear {{1}},

You're invited to {{2}}! Your Visitor Pass is attached above — please present the QR code at the entry counter for access.

Event Details:
Date: {{3}}
Location: {{4}}

We look forward to your participation.

Regards,
Team GetOut
```

**Footer:** leave blank.

**Buttons:**
- Button type: **Visit website** → **Dynamic URL**
- Button text: `Get Directions`
- URL (the fixed base Meta locks in at approval time): `https://getout.live/venue/` with the dynamic `{{1}}` suffix filled at send time as the event's own code (e.g. `AL8C86`) — this reuses the exact same `app/venue/[code]/route.ts` redirect that section 3's `event_reminder` button already points at (it 302s to `Campaign.venueLink`, falling back sensibly when unset), so no new backend route is needed. You can reuse this same base URL text across multiple templates — Meta ties the fixed base to each template's own approval, not globally, so `event_reminder`, `registration_invite_v2`, and section 8's `registration_pass_img_v2` can each independently approve the identical `https://getout.live/venue/` base.

**Sample content:**
- Header (image) → any sample JPG/PNG Pinnacle's form accepts
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `5 September 2026, 6:00 PM`
- Body `{{4}}` → `Phoenix Arena, Hyderabad`
- Button `{{1}}` → `AL8C86` (a sample event code — any URL-safe string is fine here)

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleRegistrationInvite`, called from `app/api/campaigns/[id]/registrations/import/route.ts`):
1. Guest's name
2. Event name
3. Event date/time label (IST)
4. Venue/location
- Button `{{1}}` = the event's own code, landing the guest's tap on `/venue/<code>`, which redirects to the real maps link

**Naming:** the code's default template name is `registration_invite_v2` — if Pinnacle assigns a different name, set the env var `PINNACLE_TPL_REGISTRATION_INVITE` to match, or every send will fail with "template not found."

---

## 8. Registration confirmation (self-registration)

Sent when a guest registers **themselves** through the public event page — the original registration template, submitted before this doc existed, and the one section 7's invite wording is modeled on ("Thank you for registering" vs. "You're invited"). Same Image-header Visitor Pass mechanics as section 7.

**Same live bug as section 7, same fix:** the original `registration_pass_img` also put the Directions link as a bare URL in the body (`Directions: {{5}}`), which means every real buyer who's ever self-registered has hit the same "tapping the pass image opens Google Maps instead of the image" problem — this wasn't limited to the admin-invite feature. Fixed the same way: a "Get Directions" button instead of a body variable, submitted fresh as `registration_pass_img_v2` (components can't be edited on an approved template).

| Field | Value |
|---|---|
| **Template name** | `registration_pass_img_v2` |
| **Category** | Utility |
| **Type of utility template** | Custom |
| **Language** | English |

**Header:**
- Template type: **Image**
- No sample image needed at submission beyond whatever Pinnacle's form requires as a placeholder — the real Visitor Pass PNG is supplied per send (`lib/pinnacle-whatsapp.ts#sendPinnacleRegistrationConfirmation`'s `passImageUrl`).

**Body:**
```
Dear {{1}},

Your Visitor Pass for {{2}} is attached above — please present the QR code at the entry counter for access.

Event Details:
Date: {{3}}
Location: {{4}}

We look forward to your participation.

Regards,
Team GetOut
```

**Footer:** leave blank.

**Buttons:**
- Button type: **Visit website** → **Dynamic URL**
- Button text: `Get Directions`
- URL: `https://getout.live/venue/` with the dynamic `{{1}}` suffix — identical button setup to section 7's, reusing the same `/venue/<code>` redirect (see that section for why the same base URL text is fine to reuse across templates).

**Sample content:**
- Header (image) → any sample JPG/PNG Pinnacle's form accepts
- Body `{{1}}` → `Priya`
- Body `{{2}}` → `Sunburn Festival 2026`
- Body `{{3}}` → `5 September 2026, 6:00 PM`
- Body `{{4}}` → `Phoenix Arena, Hyderabad`
- Button `{{1}}` → `AL8C86`

**Advanced settings:** default validity is fine.

**Variable mapping** (already wired in the code — see `lib/pinnacle-whatsapp.ts#sendPinnacleRegistrationConfirmation`, called from `app/api/public/campaigns/[code]/event/register/route.ts`):
1. Guest's name
2. Event name
3. Event date/time label (IST)
4. Venue/location
- Button `{{1}}` = the event's own code

**Naming:** the code's default template name is `registration_pass_img_v2` — if Pinnacle assigns a different name, set the env var `PINNACLE_TPL_REGISTRATION` to match.

---

## 9. Payment information broadcast (Campaign → "Payment information")

Sent from **Admin → Campaign → Run Campaign** with message type **Payment information (image + fixed text)**. The poster with the payment details (e.g. the ASBL Legacy One-Time Payment creative) is uploaded per send and goes out as the message's **Image header** — it's the only place the details appear. The body is fixed wording with just the recipient's name as a variable. Deliberately **no buttons and no URL** anywhere, so nothing can hijack the header image's tap-to-view on mobile (see sections 7–8 for that history).

| Field | Value |
|---|---|
| **Template name** | `asbl_otp_payment_info` |
| **Category** | Marketing (promotional pricing — Meta will classify it as Marketing even if submitted as Utility) |
| **Language** | English |

**Header:**
- Template type: **Image** (any sample JPG/PNG for the form — the real poster is supplied per send)

**Body** (the `*asterisks*` are WhatsApp bold):
```
Hi {{1}},

*ASBL LEGACY - Payment Information*

The *One-Time Payment (OTP)* option is available for *ASBL LEGACY.*

The relevant payment information is provided below for your reference.

Regards,
Team ASBL
```

**Footer:** leave blank.

**Buttons:** none. (Optionally a "Stop promotions" Quick Reply, as on the other Marketing templates — it does not cause the link-card problem, but it would have to be approved as part of the template, since components can't be edited later.)

**Sample content:**
- Header (image) → any sample JPG/PNG
- Body `{{1}}` → `Sriya`

**Variable mapping** (wired in `lib/pinnacle-whatsapp.ts#sendPinnaclePaymentInfoBroadcast`, called from `app/api/admin/broadcasts/route.ts` when `kind` is `PAYMENT_INFO`):
1. Recipient's name (falls back to "there" when a contact has no name)

**Naming:** the code's default template name is `asbl_otp_payment_info` — if you approve it under a different name, set `PINNACLE_TPL_PAYMENT_INFO` to match, or every send will fail with "template not found."

**Delivery caveat:** this is a Marketing template, and every Marketing template sent from this WABA number so far has been subject to Meta's per-recipient "healthy ecosystem engagement" pacing (error 131049 — see sections 2 and 6), so some recipients may never receive it even though Pinnacle accepts the send. Check the number's quality rating before a large send, and only send to contacts who have opted in.

---

## Scheduling this (Vercel Cron + your plan)

`app/api/cron/event-reminders/route.ts` is wired up to run on a schedule via `vercel.json`'s `crons` entry (`*/15 * * * *` — every 15 minutes), and it's protected by a shared secret: set an env var `CRON_SECRET` to any random string in your Vercel project settings (Settings → Environment Variables) — Vercel automatically sends it as `Authorization: Bearer <value>` when it calls the route, and the route refuses to run without it.

**Important — check your Vercel plan before deploying this.** As of Vercel's current docs:
- **Hobby plan:** cron jobs can only run **once per day**, with timing accurate to within the hour (not the minute). A `*/15 * * * *` schedule will fail to deploy on Hobby with an error like "Hobby accounts are limited to daily cron jobs."
- **Pro / Enterprise:** cron jobs can run as often as once per minute, with per-minute accuracy — this is what the 15-minute schedule above needs to actually catch events inside their 1-hour reminder window.

If `get-out-asbl` is on a Pro (or Enterprise) plan already, you don't need to do anything else — the schedule above just works. If it's still on Hobby, you have two options:
1. **Upgrade to Pro** (simplest — also needed for anything else on this app that benefits from more frequent background jobs later).
2. **Keep Hobby and use an external scheduler** (e.g. cron-job.org, EasyCron) to hit `https://getout.live/api/cron/event-reminders` every 10–15 minutes with the header `Authorization: Bearer <your CRON_SECRET>` — the route itself doesn't care who calls it, only that the secret matches, so this works identically to Vercel's own cron. In that case you can leave the `crons` entry out of `vercel.json` (or set it to `0 3 * * *`, once a day, so Hobby's deploy check passes) and let the external service do the frequent calling instead.

---

## Where to submit these

In the same Pinnacle "WhatsApp Template Form" you already have open — the same place you'd have submitted `ticket_confirmation`, `payment_declined`, `booking_cancelled` and `user_login_otp` originally.

---

## Env vars this feature needs

Add these to your Vercel project's Environment Variables (and to `.env.local` for local testing) once you've created the templates — they only matter if Pinnacle assigns a different name than the defaults above, but it's worth setting them explicitly so a rename in Pinnacle later doesn't require a code change:

```
PINNACLE_TPL_EVENT_CANCELLED=event_cancelled
PINNACLE_TPL_EVENT_RESCHEDULED=event_rescheduled
PINNACLE_TPL_CAMPAIGN_BROADCAST=event_campaign_broadcast_2
PINNACLE_TPL_PAYMENT_INFO=asbl_otp_payment_info
PINNACLE_TPL_REGISTRATION_INVITE=registration_invite_v2
PINNACLE_TPL_REGISTRATION=registration_pass_img_v2
```
