import { withTimeout } from "./with-timeout";

/**
 * Pinnacle (Pinnacle Teleservices) WhatsApp Business API client — the
 * single BSP this app uses for every business-initiated WhatsApp message:
 *   - login OTP            (lib/whatsapp-otp.ts)
 *   - ticket confirmation  (lib/tickets.ts#finalizePaidOrder)
 *   - payment declined     (lib/tickets.ts#markOrderFailed)
 *   - booking cancelled    (lib/refunds.ts#cancelOrder)
 *   - feedback form invite (app/api/campaigns/[id]/feedback-form/send)
 *   - custom message       (app/api/campaigns/[id]/messages)
 *   - event cancelled      (lib/refunds.ts#cancelEntireEvent)
 *   - event rescheduled    (app/api/campaigns/[id]/reschedule)
 *
 * This replaces the earlier split setup — Meta Cloud API (direct) for OTP
 * and Twilio's Content API for ticket confirmation — with one provider.
 *
 * Pinnacle's current product is their "Cloud" WhatsApp API, which is a thin
 * wrapper over Meta's Graph API: the request BODY below is the standard
 * WhatsApp Cloud API `template` message shape, unchanged. What differs per
 * account is only (a) the base URL, (b) how the number/sender is addressed
 * in the path, and (c) the auth header. Those three are the ONLY things you
 * should need to touch, and they're all env-driven and flagged with
 * `⚠️ UPDATE` below so you don't have to hunt for them.
 *
 * Confirmed against Pinnacle's own Postman collection (partnersv1.pinbot.ai,
 * v3, `apikey` header, standard Cloud-API body) — those are the DEFAULTS
 * below, so the only two values you MUST set are the secret key and your
 * number id:
 *
 *   PINNACLE_API_KEY          ⚠️ REQUIRED — the API key Pinnacle gave you
 *   PINNACLE_WABA_NUMBER_ID   ⚠️ REQUIRED — your WhatsApp phone-number id
 *                             (the `{{phonenumberid}}` in Pinnacle's URL)
 *
 * Everything else already defaults to Pinnacle's confirmed values and only
 * needs overriding if they tell you otherwise:
 *   PINNACLE_API_BASE_URL     default https://partnersv1.pinbot.ai
 *   PINNACLE_API_VERSION      default v3
 *   PINNACLE_AUTH_SCHEME      default apikey  (their header is `apikey: <key>`)
 *   PINNACLE_SEND_PATH        default "messages" — see the note below
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️  ENDPOINT NOTE — read this before going live.
 * The Postman sample Pinnacle shared uses `/marketing_messages` (Meta's
 * "MM Lite" / Marketing Messages Lite API), which ONLY accepts
 * MARKETING-category templates. Every message this app sends is
 * transactional — OTP is an AUTHENTICATION template, and ticket / payment /
 * cancellation are UTILITY templates — which go through the STANDARD
 * `/messages` endpoint (authentication templates are actively rejected on
 * the marketing endpoint). So the default here is `messages`, NOT
 * `marketing_messages`. If Pinnacle explicitly tells you to route
 * everything through the marketing endpoint, set PINNACLE_SEND_PATH=
 * marketing_messages — but confirm OTP still works there first.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Style: lazy config reads (importing this module never throws just because
 * env isn't set — only sending does),
 * a hard request timeout, and it NEVER logs the OTP code or message body,
 * only the HTTP status + Pinnacle's error response, which is the
 * delivery-side detail worth seeing in Vercel logs when a send fails.
 */

const REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_LANGUAGE = "en";

function getApiKey(): string {
  const key = process.env.PINNACLE_API_KEY;
  if (!key) throw new Error("PINNACLE_API_KEY is not configured.");
  return key;
}

function getBaseUrl(): string {
  // Confirmed host from Pinnacle's Postman collection. Overridable in case
  // they move you to a different partner host.
  const base = process.env.PINNACLE_API_BASE_URL || "https://partnersv1.pinbot.ai";
  return base.replace(/\/$/, "");
}

function getNumberId(): string {
  const id = process.env.PINNACLE_WABA_NUMBER_ID;
  if (!id) throw new Error("PINNACLE_WABA_NUMBER_ID is not configured.");
  return id;
}

/** Pinnacle's Postman collection sends the key in a raw `apikey` header
 *  (NOT a Bearer token), so that's the default. Set PINNACLE_AUTH_SCHEME=
 *  bearer only if they later move you to Bearer auth. */
function getAuthHeader(): Record<string, string> {
  const key = getApiKey();
  const scheme = (process.env.PINNACLE_AUTH_SCHEME || "apikey").toLowerCase();
  if (scheme === "bearer") return { Authorization: `Bearer ${key}` };
  return { apikey: key };
}

/** Assembles `${base}/{version}/{numberId}/{path}`, matching Pinnacle's
 *  `https://partnersv1.pinbot.ai/v3/{phonenumberid}/messages` shape. The
 *  path defaults to "messages" (standard endpoint, for the UTILITY /
 *  AUTHENTICATION templates this app sends) — see the endpoint note in the
 *  file header before switching it to "marketing_messages". */
function sendEndpoint(): string {
  const version = process.env.PINNACLE_API_VERSION || "v3";
  const path = process.env.PINNACLE_SEND_PATH || "messages";
  return `${getBaseUrl()}/${version}/${getNumberId()}/${path}`;
}

type TemplateComponent = Record<string, unknown>;

/** Low-level send of one approved template. `headerParams` fill a TEXT
 *  header's own {{1}} (a template's header carries at most one variable —
 *  Meta's own limit, matching the "Your title can't include more than one
 *  variable" note in Pinnacle's template form). `headerImageUrl`, instead,
 *  is for a template whose header component is an IMAGE rather than text —
 *  Meta's Cloud API shape for that is `{ type: "header", parameters: [{
 *  type: "image", image: { link } }] }`; mutually exclusive with
 *  `headerParams` in practice (a template's header is one or the other,
 *  never both), so passing both would produce two header components and
 *  Meta would reject the send — callers should only ever set one.
 *  `bodyParams` fill the body's {{1}}, {{2}}, … in order — header and body
 *  variables are numbered independently, each starting at {{1}}, since
 *  they're separate template components. `otpButtonCode`, when given, adds
 *  the COPY_CODE button component an Authentication-category template with
 *  a "Copy code" button requires (the code is carried on the button
 *  separately from the body, even though it's the same value). Throws on
 *  any non-2xx / network failure / timeout — callers decide how to surface
 *  that. */
async function sendTemplate(opts: {
  toE164: string;
  template: string;
  language?: string;
  headerParams?: string[];
  headerImageUrl?: string;
  bodyParams?: string[];
  otpButtonCode?: string;
  urlButtonParam?: string;
}): Promise<void> {
  const to = opts.toE164.replace(/^\+/, "");

  const components: TemplateComponent[] = [];
  if (opts.headerParams && opts.headerParams.length > 0) {
    components.push({
      type: "header",
      parameters: opts.headerParams.map((text) => ({ type: "text", text })),
    });
  }
  if (opts.headerImageUrl) {
    components.push({
      type: "header",
      parameters: [{ type: "image", image: { link: opts.headerImageUrl } }],
    });
  }
  if (opts.bodyParams && opts.bodyParams.length > 0) {
    components.push({
      type: "body",
      parameters: opts.bodyParams.map((text) => ({ type: "text", text })),
    });
  }
  if (opts.otpButtonCode) {
    components.push({
      type: "button",
      sub_type: "COPY_CODE",
      index: "0",
      parameters: [{ type: "coupon_code", coupon_code: opts.otpButtonCode }],
    });
  }
  // Dynamic URL button (sub_type "url"): the template defines a URL button
  // whose dynamic {{1}} suffix must be supplied at send time, or Meta
  // rejects the send (#132018 "Button at index 0 must be of type Url").
  if (opts.urlButtonParam !== undefined) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: opts.urlButtonParam }],
    });
  }

  let res: Response;
  try {
    res = await withTimeout(
      fetch(sendEndpoint(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: opts.template,
            language: { code: opts.language || DEFAULT_LANGUAGE },
            ...(components.length > 0 ? { components } : {}),
          },
        }),
      }),
      REQUEST_TIMEOUT_MS,
      "Pinnacle WhatsApp request timed out"
    );
  } catch (err) {
    throw new Error(
      `Pinnacle WhatsApp request failed: ${err instanceof Error ? err.message : "network error"}`
    );
  }

  const bodyText = await res.text().catch(() => "");

  if (!res.ok) {
    // Never includes bodyParams/OTP — only Pinnacle's own error payload.
    console.error("[pinnacle-whatsapp] send failed", opts.template, res.status, bodyText.slice(0, 500));
    throw new Error(`Pinnacle WhatsApp send failed with status ${res.status}`);
  }

  // A 2xx status alone isn't proof the message actually went anywhere — some
  // BSP wrappers (unlike Meta's raw Graph API, which returns a non-2xx on a
  // rejected send) return HTTP 200 with the real failure embedded in the
  // JSON body instead (e.g. an `error` field, or simply no `messages` array
  // with a message id). Silently treating that as success is exactly how a
  // "sent" admin panel entry can correspond to nothing ever reaching the
  // recipient's phone — so this checks the body's actual shape, not just
  // the status code, and logs it either way (still never the message text
  // itself) so a real delivery problem shows up in Vercel's logs instead of
  // only surfacing as a customer report days later.
  let parsed: unknown;
  try {
    parsed = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    parsed = null;
  }
  const asRecord = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  const hasMessageId =
    !!asRecord &&
    Array.isArray(asRecord.messages) &&
    asRecord.messages.length > 0 &&
    typeof (asRecord.messages[0] as Record<string, unknown> | undefined)?.id === "string";
  const embeddedError = asRecord?.error ?? asRecord?.errors ?? null;

  if (embeddedError || !hasMessageId) {
    console.error(
      "[pinnacle-whatsapp] send returned 200 but doesn't look delivered",
      opts.template,
      res.status,
      bodyText.slice(0, 500)
    );
    throw new Error("Pinnacle WhatsApp send did not return a message id — see logs for the raw response.");
  }

  console.log("[pinnacle-whatsapp] send accepted", opts.template, (asRecord!.messages as Array<{ id: string }>)[0].id);
}

function tpl(envVar: string, fallback: string): string {
  return process.env[envVar] || fallback;
}

/** Login OTP. The live `user_login_otp` template is a one-tap
 *  Authentication template whose button Meta types as "url" (sub_type
 *  "url", index 0) — it renders as "Copy code" on devices without autofill
 *  support (see the delivered message). For this button type the parameter
 *  IS the OTP code: it's the value the button copies / autofills, which is
 *  the whole point of an OTP button. So `code` fills BOTH the body's {{1}}
 *  and the button param — passing anything else would make "Copy code" copy
 *  the wrong value. (This is Meta's designed OTP autofill mechanism, not a
 *  secret-in-a-tracking-URL: the same code is already in the message body.)
 *
 *  If you later switch to a copy-code-typed Authentication template instead,
 *  pass `otpButtonCode: code` in place of `urlButtonParam` (sendTemplate
 *  supports both button shapes). */
export async function sendPinnacleOtp(toE164: string, code: string): Promise<void> {
  await sendTemplate({
    toE164,
    template: tpl("PINNACLE_TPL_OTP", "user_login_otp"),
    language: process.env.PINNACLE_TPL_OTP_LANGUAGE || DEFAULT_LANGUAGE,
    bodyParams: [code],
    urlButtonParam: code,
  });
}

/** Ticket confirmation (UTILITY). Body vars, in order:
 *  1=buyerName, 2=eventName, 3=bookingId, 4=dateTime, 5=venue, 6=ticketUrl,
 *  7=venueLink (maps/directions URL for the venue). Adding {{7}} requires the
 *  `ticket_confirmation` template to be updated + re-approved in Pinnacle. */
export async function sendPinnacleTicketConfirmation(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  bookingId: string;
  dateTime: string;
  venue: string;
  ticketUrl: string;
  venueLink: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_TICKET", "ticket_confirmation"),
    bodyParams: [
      opts.buyerName,
      opts.eventName,
      opts.bookingId,
      opts.dateTime,
      opts.venue,
      opts.ticketUrl,
      opts.venueLink,
    ],
  });
}

/** Event registration confirmation (UTILITY). Sent when someone completes a
 *  REGISTRATION-type event. The designed Visitor Pass is delivered as the
 *  message's IMAGE HEADER (a server-rendered PNG — see
 *  app/api/public/event-registrations/[id]/pass-image), so the pass shows
 *  directly in the chat. Body vars, in order:
 *    1=name, 2=eventName, 3=dateLabel, 4=location, 5=mapsUrl
 *
 *  Requires a template (default name `registration_pass`, overridable via
 *  PINNACLE_TPL_REGISTRATION) approved in Pinnacle with an IMAGE header and a
 *  5-variable body — NO button (matching the live-approved template). The
 *  maps link is the 5th body var. Suggested body:
 *
 *    Dear {{1}},
 *
 *    Your Visitor Pass for {{2}} is attached above — please present the QR
 *    code at the entry counter for access.
 *
 *    Event Details:
 *    Date: {{3}}
 *    Location: {{4}}
 *    Directions: {{5}}
 *
 *    We look forward to your participation.
 *
 *    Regards,
 *    Team GetOut
 */
export async function sendPinnacleRegistrationConfirmation(opts: {
  toE164: string;
  name: string;
  eventName: string;
  dateLabel: string;
  location: string;
  mapsUrl: string;
  passImageUrl: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_REGISTRATION", "registration_pass"),
    headerImageUrl: opts.passImageUrl,
    bodyParams: [opts.name, opts.eventName, opts.dateLabel, opts.location, opts.mapsUrl],
  });
}

/** Registration INVITE — the admin-side, bulk-registration counterpart of
 *  sendPinnacleRegistrationConfirmation. Used when the organiser registers
 *  guests on their behalf (Bulk register guests), so the wording is an
 *  invitation ("You're invited …") rather than a "thank you for registering"
 *  confirmation.
 *
 *  Shape: IMAGE header + 5 body vars, NO button — identical structure to the
 *  self-registration pass (which is what actually delivers). We tried a "Get
 *  Directions" dynamic-URL button instead, but WhatsApp accepted-then-silently-
 *  dropped every message with that button (the /venue/<code> base 302-redirects
 *  off-domain, which WhatsApp disallows in CTA buttons), so directions went
 *  back into the body as the 5th variable.
 *    1=name, 2=eventName, 3=dateLabel, 4=location, 5=directions (maps URL)
 *
 *  `directions` (var 5) is the venue's maps link so guests can navigate in one
 *  tap. WhatsApp renders a small link-preview card for any body URL (template
 *  bodies can't disable previews via the API), so the pass image sits above and
 *  the Directions link below — tap the image for the QR, tap the link for the map.
 *
 *  Requires a template (default name `registration_new_invite`, overridable via
 *  PINNACLE_TPL_REGISTRATION_INVITE) approved in Pinnacle with an IMAGE header,
 *  a 5-variable body, and no buttons. Suggested body:
 *
 *    Dear {{1}},
 *
 *    You're invited to {{2}}! Your Visitor Pass is attached above — please
 *    present the QR code at the entry counter for access.
 *
 *    Event Details:
 *    Date: {{3}}
 *    Location: {{4}}
 *    Directions: {{5}}
 *
 *    We look forward to your participation.
 *
 *    Regards,
 *    Team GetOut
 */
export async function sendPinnacleRegistrationInvite(opts: {
  toE164: string;
  name: string;
  eventName: string;
  dateLabel: string;
  location: string;
  directions: string;
  passImageUrl: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_REGISTRATION_INVITE", "registration_new_invite"),
    headerImageUrl: opts.passImageUrl,
    bodyParams: [opts.name, opts.eventName, opts.dateLabel, opts.location, opts.directions],
  });
}

/** Payment declined (UTILITY). Body vars: 1=buyerName, 2=eventName,
 *  3=retryUrl (the event page, so they can book again). */
export async function sendPinnaclePaymentDeclined(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  retryUrl: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_PAYMENT_DECLINED", "payment_declined"),
    bodyParams: [opts.buyerName, opts.eventName, opts.retryUrl],
  });
}

/** Booking cancelled + refund (UTILITY). Body vars: 1=buyerName,
 *  2=bookingId, 3=eventName, 4=refundAmount (already formatted, no ₹). */
export async function sendPinnacleCancellation(opts: {
  toE164: string;
  buyerName: string;
  bookingId: string;
  eventName: string;
  refundAmount: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_CANCELLATION", "booking_cancelled"),
    bodyParams: [opts.buyerName, opts.bookingId, opts.eventName, opts.refundAmount],
  });
}

/** Feedback-form invite (UTILITY). Body vars: 1=buyerName, 2=eventName,
 *  3=feedbackUrl (the /feedback/<code> link — see
 *  lib/event-feedback.ts#feedbackFormPublicUrl). Requires an
 *  `event_feedback_invite` template to be created and approved in
 *  Pinnacle/Meta first — see the ready-to-submit template text handed to
 *  the customer alongside this feature. */
export async function sendPinnacleFeedbackInvite(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  feedbackUrl: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_FEEDBACK_INVITE", "event_feedback_invite"),
    bodyParams: [opts.buyerName, opts.eventName, opts.feedbackUrl],
  });
}

/** The admin "Custom Message" broadcast. Meta never allows a truly
 *  free-text send — every send is a pre-approved template — so the
 *  admin-written message (capped at
 *  lib/event-feedback.ts#CUSTOM_MESSAGE_MAX_LENGTH characters, with margin
 *  held back from Meta's real 1,024-char body limit for the "Hi {name}, "
 *  prefix and "- {organiser}" sign-off below) fills this template's own
 *  structure: a Header showing the event name (Pinnacle's header field
 *  allows exactly one variable), a body that greets the buyer by name
 *  before the message, and a sign-off naming the organiser — matching the
 *  customer's own Pinnacle template-form layout (Header / Body / Footer /
 *  Buttons).
 *
 *  This is MARKETING category, not Utility — every attempt to get a
 *  free-text "admin types anything" template approved as Utility has been
 *  auto-reclassified by Meta on approval (three names tried:
 *  event_custom_message, event_update_message, event_ticket_update, all
 *  approved as Marketing regardless of the submitted category). The
 *  customer has accepted Marketing category for this feature. Marketing
 *  sends are subject to Meta's per-recipient "healthy ecosystem engagement"
 *  pacing (error 131049) — some sends to some recipients will be silently
 *  withheld by Meta even after a successful accept, independent of
 *  anything this code does; see lib/whatsapp-billing.ts for how the cost
 *  of these sends is tracked regardless of delivery outcome.
 *
 *  `event_organizer_update` (this template) is the FOURTH name used for
 *  this feature — same Header/Body layout as `event_ticket_update` before
 *  it, plus a "Stop promotions" quick-reply opt-out button, which Pinnacle
 *  recommends for Marketing templates to reduce blocks and improve quality
 *  rating (relevant to the 131049 pacing behavior above). See
 *  WHATSAPP_TEMPLATES.md section 2 for the full history and current
 *  approved template text. */
export async function sendPinnacleCustomMessage(opts: {
  toE164: string;
  eventName: string;
  buyerName: string;
  organizerName: string;
  body: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_CUSTOM_MESSAGE", "event_organizer_update"),
    headerParams: [opts.eventName],
    bodyParams: [opts.buyerName, opts.body, opts.organizerName],
  });
}

/** Automated "event starting soon" reminder (UTILITY), fired by
 *  app/api/cron/event-reminders/route.ts at 24 hours and again at 1 hour
 *  before Campaign.startDate — never admin-triggered, unlike every other
 *  function in this file. Two lessons from this session's real Meta
 *  template-validation rejections are both applied here: (1) the header is
 *  fully static, no variable at all — nothing for the "too many variables
 *  for its length" or "can't start/end on a variable" rules to catch; (2)
 *  `timePhrase` and `whenText` are combined into ONE body placeholder
 *  (`{{3}}` below) rather than two separate ones, keeping this template at
 *  3 body variables — the same count as the two other templates that
 *  already passed Meta review (event_feedback_invite, event_custom_message)
 *  — instead of 4, which is exactly the kind of variable-heavy body that
 *  triggered "too many variables for its length" last time. Body vars, in
 *  order: 1=buyerName, 2=eventName, 3="in {timePhrase} ({whenText})" e.g.
 *  "in 24 hours (5 September 2026, 6:00 PM)" — anchored by static text on
 *  both ends ("Hi " ... "there!").
 *
 *  Also carries a "Get Directions" button (Meta dynamic-URL button —
 *  sendTemplate's urlButtonParam). `eventCode` is the ONLY thing sent for
 *  it: Meta only lets a template button's URL vary by a SUFFIX appended to
 *  a fixed base domain fixed at template-approval time, so the button's
 *  approved base URL is this app's own `/venue/` path (see
 *  lib/slug.ts#venueDirectionsPublicUrl), and app/venue/[code]/route.ts is
 *  what actually 302s the tap to the event's real venueLink — there's no
 *  way to hand Meta an arbitrary per-event Google Maps domain directly.
 *
 *  Requires an `event_reminder` template to be created and approved in
 *  Pinnacle/Meta first — see WHATSAPP_TEMPLATES.md for the ready-to-submit
 *  text. */
export async function sendPinnacleEventReminder(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  eventCode: string;
  timePhrase: string;
  whenText: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_EVENT_REMINDER", "event_reminder"),
    bodyParams: [opts.buyerName, opts.eventName, `in ${opts.timePhrase} (${opts.whenText})`],
    urlButtonParam: opts.eventCode,
  });
}

/** Full event cancellation (UTILITY) — sent once per PAID buyer by
 *  lib/refunds.ts#cancelEntireEvent, NOT the generic per-booking
 *  sendPinnacleCancellation above (that one is deliberately skipped for
 *  this path — see cancelEntireEvent's own comment for why a buyer who
 *  didn't request anything themselves deserves clearer wording). Body
 *  vars: 1=buyerName, 2=eventName, 3=refundAmount (already formatted, no ₹
 *  — same convention as sendPinnacleCancellation). No button: there's
 *  nothing actionable to offer once the whole event is off.
 *
 *  Requires an `event_cancelled` template to be created and approved in
 *  Pinnacle/Meta first — see WHATSAPP_TEMPLATES.md. */
export async function sendPinnacleEventCancellation(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  refundAmount: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_EVENT_CANCELLED", "event_cancelled"),
    bodyParams: [opts.buyerName, opts.eventName, opts.refundAmount],
  });
}

/** Event reschedule notice (UTILITY), sent once per then-PAID buyer when
 *  the organiser moves an event's date/time (and optionally its venue) —
 *  see app/api/campaigns/[id]/reschedule/route.ts. Static header, same
 *  "no variable in the header" lesson as sendPinnacleEventReminder above.
 *  Body vars: 1=buyerName, 2=eventName, 3="New date & time…" — a combined
 *  date-(and-venue-if-changed) phrase, same "combine related info into one
 *  placeholder" pattern sendPinnacleEventReminder uses for
 *  timePhrase+whenText, keeping this template at 3 body variables like
 *  every other template that has already passed Meta review.
 *
 *  Carries a "View & Respond" dynamic URL button whose approved base is
 *  this app's own `/orders/` path — a SEPARATE approved base URL from the
 *  `/venue/` button sendPinnacleEventReminder uses (Meta locks each
 *  template's button to one fixed base at approval time, so this needed
 *  its own). `orderToken` is the order's own publicToken, landing the
 *  buyer straight on their ticket page (app/orders/[id]/page.tsx) — where
 *  the actual Accept / Decline-and-refund choice lives.
 *
 *  Requires an `event_rescheduled` template to be created and approved in
 *  Pinnacle/Meta first — see WHATSAPP_TEMPLATES.md. */
export async function sendPinnacleEventRescheduled(opts: {
  toE164: string;
  buyerName: string;
  eventName: string;
  whenVenuePhrase: string;
  orderToken: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_EVENT_RESCHEDULED", "event_rescheduled"),
    bodyParams: [opts.buyerName, opts.eventName, opts.whenVenuePhrase],
    urlButtonParam: opts.orderToken,
  });
}

/** The admin/Event-Partner "Campaign" broadcast — sends a promotional
 *  message to an uploaded/picked contact list, with an optional header
 *  image and a "Book Now" dynamic-URL button linking straight to the
 *  promoted event's storefront page (lib/slug.ts#eventStorefrontPublicUrl).
 *  The compose screen (app/admin/(shell)/broadcasts/new/page.tsx) defaults
 *  `imageUrl` to the promoted event's own poster (Campaign.eventBannerUrl,
 *  falling back to eventDetailBannerUrl) — "for image use event image" —
 *  though the sender can still upload a different image instead; this
 *  function itself doesn't care which source `imageUrl` came from.
 *
 *  Was originally designed to read as UTILITY (a plain image + short body +
 *  one button, no discount/urgency language, no opt-out quick-reply) in
 *  hopes Meta would approve it that way — but as with event_custom_message
 *  before it, Meta's own content review had the final say: the first
 *  version (`event_campaign_broadcast`, Template ID 3749670) was approved
 *  08-09-2026 under Category: Marketing, not Utility. That alone wasn't the
 *  real problem — every single send through it then failed with error
 *  131049 ("This message was not delivered to maintain healthy ecosystem
 *  engagement"), confirmed via Pinnacle's own API Message Report against
 *  two different recipient numbers, i.e. every send, not a per-recipient
 *  fluke. The first attempted fix was a resubmission with a "Stop
 *  promotions" Quick Reply opt-out button added (Pinnacle's form recommends
 *  this for Marketing templates): `event_campaign_broadcast_2` (Template ID
 *  3750588), submitted directly as Marketing, approved 09-09-2026 — same
 *  Header/Body/Book Now button as before, plus that one opt-out button.
 *
 *  **It didn't work.** A live test send through event_campaign_broadcast_2
 *  failed with the identical error 131049. Checking Pinnacle's Message
 *  Report further at that point showed the real pattern: EVERY
 *  Marketing-category template ever sent from this WABA number
 *  (919247915034) has failed with 131049 — event_ticket_update,
 *  event_update_message, event_organizer_update (previously, incorrectly,
 *  documented here as "fixed" by its opt-out button — it was never actually
 *  verified against the Message Report and that claim was wrong), and both
 *  Campaign broadcast templates, opt-out button or not, brand-new template
 *  or heavily resubmitted one. This is a whole-number problem (this WABA
 *  number's marketing-message health/pacing with Meta) — not something any
 *  one template's wording, category, or button layout can fix. This send
 *  code still points at event_campaign_broadcast_2 (no reason to believe an
 *  older template name would do any better), but don't expect these sends
 *  to actually deliver until the underlying number-level issue is resolved
 *  — see WHATSAPP_TEMPLATES.md sections 2 and 6 for the full history and the
 *  recommended next diagnostic step (checking this number's Quality Rating
 *  and Messaging Limit tier in Meta Business Manager). Nothing here depends
 *  on category, and the opt-out button needs no wiring (a tap just sends
 *  "Stop promotions" back as an inbound message, which Meta records as an
 *  opt-out signal on its own side) — see also
 *  lib/whatsapp-billing.ts#getBroadcastRatePaise's comment on why the rate
 *  still doesn't vary by category (a flat rate, unlike Custom Message's
 *  Utility/Marketing split).
 *
 *  Body vars: 1=recipientName (falls back to a generic greeting when a
 *  contact has no name — see the call site), 2=messageText (the admin/
 *  partner-written promo copy). `eventCode` fills the Book Now button's
 *  dynamic suffix, resolving to the exact same URL
 *  eventStorefrontPublicUrl(eventCode) produces
 *  (`${base}/campaign/{code}/event`) — the template's approved button base
 *  must be this app's own `/campaign/` path with a static `/event` suffix
 *  baked into the approved button text, OR (simpler, and what
 *  WHATSAPP_TEMPLATES.md specifies) the button's dynamic parameter is
 *  `{code}/event` in full and the approved base is just the domain root —
 *  confirm against whichever shape Pinnacle's template editor actually
 *  produced before going live.
 *
 *  Requires the `event_campaign_broadcast_2` template (already
 *  created/approved in Pinnacle/Meta as of 09-09-2026). */
export async function sendPinnacleCampaignBroadcast(opts: {
  toE164: string;
  recipientName: string;
  messageText: string;
  imageUrl?: string;
  eventUrlSuffix: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_CAMPAIGN_BROADCAST", "event_campaign_broadcast_2"),
    ...(opts.imageUrl ? { headerImageUrl: opts.imageUrl } : {}),
    bodyParams: [opts.recipientName, opts.messageText],
    urlButtonParam: opts.eventUrlSuffix,
  });
}

/** Payment-information broadcast (MARKETING) — Admin → Campaign → Run
 *  Campaign with message type "Payment information". The poster/price
 *  creative is the IMAGE HEADER (uploaded per send, so it carries the
 *  payment details), the body is fixed wording with the recipient's name as
 *  the only variable, and there are deliberately NO buttons and no URL in the
 *  body — nothing to hijack the header image's tap-to-view on mobile.
 *    Body var: 1=recipientName
 *
 *  Requires a template (default name `asbl_otp_payment_info`, overridable via
 *  PINNACLE_TPL_PAYMENT_INFO) approved in Pinnacle with an IMAGE header and a
 *  1-variable body, no buttons. Body, character for character:
 *
 *    Hi {{1}},
 *
 *    *ASBL LEGACY - Payment Information*
 *
 *    The *One-Time Payment (OTP)* option is available for *ASBL LEGACY.*
 *
 *    The relevant payment information is provided below for your reference.
 *
 *    Regards,
 *    Team ASBL
 */
export async function sendPinnaclePaymentInfoBroadcast(opts: {
  toE164: string;
  recipientName: string;
  imageUrl: string;
}): Promise<void> {
  await sendTemplate({
    toE164: opts.toE164,
    template: tpl("PINNACLE_TPL_PAYMENT_INFO", "asbl_otp_payment_info"),
    headerImageUrl: opts.imageUrl,
    bodyParams: [opts.recipientName],
  });
}
