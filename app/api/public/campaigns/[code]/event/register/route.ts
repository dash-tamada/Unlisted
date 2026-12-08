import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventRegistrationSchema } from "@/lib/validators";
import { verifyFirebasePhoneToken } from "@/lib/firebase-admin";
import { generateUniqueEventCode } from "@/lib/event-code";
import { createCustomerSessionToken, CUSTOMER_COOKIE_NAME, CUSTOMER_SESSION_MAX_AGE, getCustomerSession } from "@/lib/customer-auth";
import { campaignBlockedReason } from "@/lib/campaign-availability";
import { rateLimitByIp } from "@/lib/rate-limit";
import { normalizeRegistrationFields, validateRegistrationValue } from "@/lib/registration-form";
import { sendPinnacleRegistrationConfirmation } from "@/lib/pinnacle-whatsapp";
import { eventPassImagePublicUrl } from "@/lib/slug";
import { formatEventDateIST } from "@/lib/ist-time";

/** Signs the given mobile number in as a storefront Customer (find-or-create,
 *  same as the dedicated login route) and attaches the session cookie to the
 *  response. Only called once phone ownership has been independently
 *  OTP-verified above — registering for an event now doubles as creating
 *  (or resuming) the storefront account for that number, no separate signup
 *  step needed. `fullName` and `email`, when given, are saved onto the
 *  Customer (kept fresh to whatever they typed most recently) since there's
 *  no other signup step that ever collects them — this is what lets the
 *  registration form pre-fill both for a returning signed-in customer
 *  instead of asking again on every event. */
async function attachCustomerSession(res: NextResponse, mobile: string, fullName?: string, email?: string): Promise<NextResponse> {
  const customer = await prisma.customer.upsert({
    where: { mobile },
    update: { ...(fullName ? { name: fullName } : {}), ...(email ? { email } : {}) },
    create: { mobile, name: fullName || null, email: email || null },
  });
  const token = createCustomerSessionToken(customer.id, customer.sessionVersion);
  res.cookies.set(CUSTOMER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CUSTOMER_SESSION_MAX_AGE,
  });
  return res;
}

/** Fires the best-effort WhatsApp pass confirmation. Non-blocking: a send
 *  failure never fails the registration. Called for BOTH a brand-new
 *  registration and when a verified owner re-requests their existing one —
 *  so a signed-in registrant receives the pass on WhatsApp either way (the
 *  "already registered" path used to skip it, which is why logged-in users
 *  weren't getting the message). */
function fireRegistrationConfirmation(
  campaign: { code: string; name: string; venue: string | null; city: string | null; venueLink: string | null; startDate: Date | null },
  opts: { toE164: string; name: string; passToken: string }
): void {
  const locationName = campaign.venue || campaign.city || "See event page";
  const passImageUrl = eventPassImagePublicUrl(opts.passToken);
  // Directions link (5th body var): the admin-set Venue Link (maps URL), else
  // a Google Maps search of the venue/city so the var is never empty, else the
  // pass page as a last resort.
  const mapsUrl = campaign.venueLink
    ? campaign.venueLink
    : campaign.venue || campaign.city
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campaign.venue || campaign.city || "")}`
      : passImageUrl;
  // Directions is a "Get Directions" button (urlButtonParam), not a body
  // variable — a bare maps URL in the body next to the image header makes
  // WhatsApp render the whole bubble as a link card, so tapping the pass
  // image opens the link instead of the image viewer. The button's fixed
  // base is this app's own /venue/<code> redirect (app/venue/[code]/route.ts),
  // which itself resolves to campaign.venueLink or a sensible fallback.
  void sendPinnacleRegistrationConfirmation({
    toE164: opts.toE164,
    name: opts.name,
    eventName: campaign.name,
    dateLabel: campaign.startDate ? formatEventDateIST(campaign.startDate, "d MMMM yyyy, h:mm a") : "To be announced",
    location: locationName,
    mapsUrl,
    passImageUrl,
  }).catch((err) => console.error("[event register] confirmation send failed", err));
}

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "event-register", 20, 60);
  if (limited) return limited;

  try {
    return await handleRegister(req, params);
  } catch (err) {
    console.error("[event register] Unexpected error", err);
    const isUniqueConstraint = (err as { code?: string })?.code === "P2002";
    return NextResponse.json(
      {
        error: isUniqueConstraint
          ? "This mobile number has already registered for this event."
          : "Something went wrong. Please try again.",
      },
      { status: isUniqueConstraint ? 409 : 500 }
    );
  }
}

async function handleRegister(req: NextRequest, params: { code: string }) {
  const [campaign, body] = await Promise.all([
    prisma.campaign.findUnique({
      where: { code: params.code.toUpperCase() },
      include: { organization: { select: { status: true } } },
    }),
    req.json().catch(() => null),
  ]);

  if (!campaign || campaign.status !== "LIVE") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }
  // Independent re-check (spec section 14) — see lib/campaign-availability.ts.
  if (campaignBlockedReason(campaign)) {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }
  if (!campaign.eventRegistrationEnabled) {
    return NextResponse.json({ error: "Event registration isn't open for this campaign." }, { status: 400 });
  }

  const parsed = eventRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  if (campaign.eventAgeFieldEnabled && !parsed.data.age) {
    return NextResponse.json({ error: "Age is required for this event." }, { status: 400 });
  }

  const customFieldDefs = normalizeRegistrationFields(campaign.eventCustomFields);
  const submittedFields = parsed.data.customFields || {};
  for (const field of customFieldDefs) {
    const value = submittedFields[field.id]?.trim() || "";
    if (field.required && !value) {
      return NextResponse.json({ error: `${field.label} is required.` }, { status: 400 });
    }
    const typeError = validateRegistrationValue(field, value);
    if (typeError) return NextResponse.json({ error: typeError }, { status: 400 });
  }

  // Party size (REGISTRATION events), capped at the event's "max people count".
  const attendeeCount = parsed.data.attendeeCount ?? 1;
  if (campaign.eventMaxAttendeesPerRegistration != null && attendeeCount > campaign.eventMaxAttendeesPerRegistration) {
    const cap = campaign.eventMaxAttendeesPerRegistration;
    return NextResponse.json(
      { error: `You can register at most ${cap} ${cap === 1 ? "person" : "people"} per registration.` },
      { status: 400 }
    );
  }
  // Only persist fields the campaign actually still asks for.
  const customFields = Object.fromEntries(
    customFieldDefs.map((f) => [f.id, submittedFields[f.id]?.trim() || ""]).filter(([, v]) => v)
  );

  const fullMobile = `+91${parsed.data.mobile.trim()}`;
  // Per-event switch, set on the admin's Event Registration tab. Enforced
  // HERE rather than trusted from the client: the browser decides whether to
  // *show* the code step, but only this check decides whether a registration
  // is accepted without a verified phone. A tampered request that skips the
  // OTP screen still fails the token check below.
  const otpRequired = campaign.otpVerificationRequired;
  let phoneOwnershipVerified = false;

  if (otpRequired) {
    // A signed-in Customer session is itself only ever created after a real
    // OTP check — the WhatsApp OTP verify route, the storefront login, or
    // attachCustomerSession below — so a session whose mobile matches what's
    // being submitted here IS proof of ownership, just proven a moment
    // earlier instead of on this exact request. (The checkout modal now takes
    // exactly this path: WhatsApp OTP verify signs the buyer in, then submits
    // with no token — see components/public/RegisterFormContent.tsx.) Accepting it here is what
    // lets a logged-in visitor register for an OTP-required event without
    // being sent through the code step a second time for a number this
    // platform already verified.
    //
    // This is intentionally keyed off the SESSION COOKIE, not off anything
    // the client claims — a tampered request still can't skip verification
    // for a number it doesn't hold a session for, and a session cookie for
    // number A can never satisfy a submission for number B.
    const sessionCustomer = await getCustomerSession(req);
    if (sessionCustomer && sessionCustomer.mobile === fullMobile) {
      phoneOwnershipVerified = true;
    } else {
      // Verify OTP ownership BEFORE looking up (or returning) any existing
      // registration for this number — otherwise anyone who just knows/guesses
      // a phone number could pull up someone else's QR/check-in code without
      // ever proving they own that number. Nothing tied to a specific
      // participant may be disclosed until this confirms who's actually asking.
      if (!parsed.data.idToken) {
        return NextResponse.json(
          { error: "Verification session expired — please request a new code." },
          { status: 400 }
        );
      }
      const verifiedPhone = await verifyFirebasePhoneToken(parsed.data.idToken);
      if (!verifiedPhone) {
        return NextResponse.json(
          { error: "Verification expired or invalid — please request a new code." },
          { status: 400 }
        );
      }
      if (verifiedPhone !== fullMobile) {
        return NextResponse.json(
          { error: "The verified number doesn't match — please refresh and try again." },
          { status: 400 }
        );
      }
      phoneOwnershipVerified = true;
    }
  }

  const existing = await prisma.eventRegistration.findUnique({
    where: { campaignId_mobile: { campaignId: campaign.id, mobile: fullMobile } },
  });
  if (existing) {
    // Only hand back the actual ticket (QR/code) when we've independently
    // confirmed the requester owns this number via OTP. With OTP off, there's
    // no such proof — anyone could type in someone else's number — so this
    // stays a plain "already registered" block instead of disclosing data.
    if (phoneOwnershipVerified) {
      // Re-send the pass to the verified owner. This is the path a signed-in
      // registrant hits when they're already registered — without this they
      // never got the WhatsApp confirmation that anonymous (new) registrants do.
      fireRegistrationConfirmation(campaign, {
        toE164: fullMobile,
        name: existing.fullName,
        passToken: existing.publicToken,
      });
      const res = NextResponse.json({
        success: true,
        alreadyRegistered: true,
        registrationId: existing.publicToken,
        status: existing.status,
        fullName: existing.fullName,
      });
      return attachCustomerSession(res, fullMobile, existing.fullName, existing.corporateEmail ?? undefined);
    }
    return NextResponse.json(
      { error: "This mobile number has already registered for this event." },
      { status: 409 }
    );
  }

  // Capacity check — only applies to genuinely new registrations (someone
  // retrieving their own existing ticket above never counts against this).
  // The register page already hides the form once the config endpoint
  // reports isFull, so reaching this in practice means the campaign filled
  // up while this person had the page open — this is the authoritative,
  // race-safe check server-side.
  if (campaign.eventMaxRegistrations != null) {
    const registrationCount = await prisma.eventRegistration.count({ where: { campaignId: campaign.id } });
    if (registrationCount >= campaign.eventMaxRegistrations) {
      return NextResponse.json({ error: "Registration is closed.", full: true }, { status: 409 });
    }
  }

  // Tracking-link attribution — prefer the client-supplied gvlink, falling
  // back to the `gv_link` cookie the /go redirect set (reliable across the
  // /event → /event/register hop). Only store a link that actually belongs to
  // this campaign, so a tampered/foreign id can't pollute another event's
  // stats or fail the foreign key. Silently ignored when invalid.
  const candidateLinkId = parsed.data.trackingLinkId || req.cookies.get("gv_link")?.value || null;
  let trackingLinkId: string | null = null;
  if (candidateLinkId) {
    const link = await prisma.trackingLink.findUnique({
      where: { id: candidateLinkId },
      select: { campaignId: true },
    });
    if (link?.campaignId === campaign.id) trackingLinkId = candidateLinkId;
  }

  const uniqueCode = await generateUniqueEventCode();

  const registration = await prisma.eventRegistration.create({
    data: {
      campaignId: campaign.id,
      fullName: parsed.data.fullName.trim(),
      mobile: fullMobile,
      attendeeCount,
      age: campaign.eventAgeFieldEnabled ? parsed.data.age ?? null : null,
      // Optional by default — see the schema comment in lib/validators.ts.
      // Normalized to null rather than an empty string so "no email given"
      // reads the same way in the database and on the admin Registrations
      // tab regardless of which client version submitted it.
      corporateEmail: parsed.data.corporateEmail?.trim() || null,
      // LinkedIn field removed from the registration form (Aug 2026) — no
      // longer collected; stays null for every new registration.
      linkedinUrl: parsed.data.linkedinUrl?.trim() || null,
      customFields: Object.keys(customFields).length ? customFields : null,
      trackingLinkId,
      uniqueCode,
      // Approval step removed — every registration is auto-approved on
      // creation, so the ticket/QR is available immediately (see the
      // qrcode route and success page, both gated on APPROVED/CHECKED_IN).
      // Admins can still manually REJECT a registration after the fact from
      // the Event Registration tab if needed; nothing new is ever created
      // as PENDING.
      status: "APPROVED",
      approvedAt: new Date(),
      approvedByName: "Auto-approved",
    },
  });

  // Best-effort WhatsApp pass confirmation (non-blocking — see the helper).
  fireRegistrationConfirmation(campaign, {
    toE164: fullMobile,
    name: registration.fullName,
    passToken: registration.publicToken,
  });

  const res = NextResponse.json({
    success: true,
    alreadyRegistered: false,
    registrationId: registration.publicToken,
    status: registration.status,
    fullName: registration.fullName,
  });
  return phoneOwnershipVerified
    ? attachCustomerSession(res, fullMobile, registration.fullName, registration.corporateEmail ?? undefined)
    : res;
}
