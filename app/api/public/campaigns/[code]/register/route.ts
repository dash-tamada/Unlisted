import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { registrationSchema, normalizeMobile } from "@/lib/validators";
import { attemptCookieName, ATTEMPT_COOKIE_MAX_AGE } from "@/lib/public-attempt";
import { getCustomerSession } from "@/lib/customer-auth";
import { attachAttemptToDisplaySession } from "@/lib/wheel-display";
import { rateLimitByIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "campaign-register", 20, 60);
  if (limited) return limited;

  try {
    return await handleRegister(req, params);
  } catch (err) {
    // Without this, an unexpected error here returns Next.js's generic HTML
    // error page instead of JSON — the client's `await res.json()` then
    // throws trying to parse HTML as JSON, and that gets misreported as an
    // unrelated Firebase error. Logging the real error server-side (visible
    // in Vercel's function logs) and always returning valid JSON fixes both
    // the crash-safety and the confusing downstream error message.
    console.error("[register] Unexpected error", err);
    const isUniqueConstraint = (err as { code?: string })?.code === "P2002";
    if (isUniqueConstraint) {
      return NextResponse.json(
        { error: "This mobile number has already participated in this campaign." },
        { status: 409 }
      );
    }
    return prismaErrorResponse(err, "Something went wrong. Please try again.", { exposeDetail: false });
  }
}

async function handleRegister(req: NextRequest, params: { code: string }) {
  // Campaign lookup (with question count folded into the same query instead
  // of a separate round trip) runs alongside request-body parsing — both are
  // independent, so there's no reason to pay for them sequentially.
  const [campaign, body] = await Promise.all([
    prisma.campaign.findUnique({
      where: { code: params.code.toUpperCase() },
      include: { _count: { select: { questions: true, participants: true } } },
    }),
    req.json().catch(() => null),
  ]);
  if (!campaign || campaign.status !== "LIVE") {
    return NextResponse.json({ error: "This campaign is not currently available." }, { status: 404 });
  }

  const isWheel = campaign.type === "SPIN_WHEEL";
  const wheelSegments = Array.isArray(campaign.wheelSegments) ? campaign.wheelSegments : [];
  const questionCount = campaign._count.questions;

  if (isWheel ? wheelSegments.length === 0 : questionCount === 0) {
    return NextResponse.json(
      { error: `This campaign's ${isWheel ? "wheel" : "quiz"} has not been configured yet.` },
      { status: 400 }
    );
  }

  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const { valid, value: mobile } = normalizeMobile(parsed.data.mobile);
  if (!valid) {
    return NextResponse.json({ error: "Enter exactly 10 digits, numbers only." }, { status: 400 });
  }
  const fullMobile = `+91${parsed.data.mobile.trim()}`;

  // Phone ownership is proven by a signed-in Customer session whose mobile
  // matches — the WhatsApp OTP verify route (see the register page client)
  // creates exactly that session after a real code check. Keyed off the
  // httpOnly session COOKIE, never a phone number the client merely claims in
  // the body, so a tampered request still can't skip verification for a number
  // it doesn't hold a session for. Skipped when the campaign has OTP turned
  // off — the number is then trusted as typed.
  if (campaign.otpVerificationRequired !== false) {
    const sessionCustomer = await getCustomerSession(req);
    if (!sessionCustomer || sessionCustomer.mobile !== fullMobile) {
      return NextResponse.json(
        { error: "Verify your number to continue — please request a new code." },
        { status: 400 }
      );
    }
  }

  // Someone who has already played gets their own result back rather than a
  // dead end. Deliberately AFTER the OTP block above, never before it: this
  // response reveals what that person won, and for a counter-collected prize
  // their result page then shows a working gift code. Checking the number
  // first would let anyone who knows a phone number walk up and collect
  // someone else's prize. On a campaign with OTP switched off the number is
  // already trusted as typed, so nothing changes there.
  const existingParticipant = await prisma.participant.findUnique({
    where: { campaignId_mobile: { campaignId: campaign.id, mobile: fullMobile } },
    include: { attempt: true },
  });

  if (existingParticipant?.attempt) {
    const previous = existingParticipant.attempt;

    // Someone who registered earlier but never actually spun still has their
    // one spin, and they may well be starting it from a big-screen QR scan
    // this time — so link them to that display session exactly as a first-time
    // registration would, or their spin would play out on their phone only
    // while the screen sat there showing nothing. Silently skipped if the
    // session has since expired or been claimed by someone else, same as the
    // first-time path: display sync never fails a real registration.
    if (isWheel && previous.status !== "SUBMITTED" && parsed.data.displaySessionId) {
      const sessionId = parsed.data.displaySessionId;
      await prisma.$transaction(async (tx) => {
        const linked = await attachAttemptToDisplaySession(tx, sessionId, campaign.id, previous.id);
        if (linked) {
          await tx.attempt.update({ where: { id: previous.id }, data: { displaySessionId: sessionId } });
        }
      });
    }

    const res = NextResponse.json({
      success: true,
      returning: true,
      attemptId: previous.id,
      type: campaign.type,
      // SUBMITTED -> send them to the result they already have, and never
      // back to the wheel. IN_PROGRESS means they registered but dropped off
      // before spinning, so they still get their one spin.
      attemptStatus: previous.status,
    });
    // Restoring the cookie is what lets the result and wheel routes recognise
    // them — they're most likely on a different device or a cleared browser,
    // which is why they ended up back on the registration form at all.
    res.cookies.set(attemptCookieName(campaign.code), previous.id, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: ATTEMPT_COOKIE_MAX_AGE,
      path: "/",
    });
    return res;
  }

  // A participant row with no attempt shouldn't exist (they're created in one
  // transaction below), but if one somehow does, the unique index would make
  // every retry fail forever with a raw P2002. Say so plainly instead.
  if (existingParticipant) {
    return NextResponse.json(
      { error: "This mobile number has already participated in this campaign." },
      { status: 409 }
    );
  }

  // Only new participants count against the cap — checked here rather than up
  // front so a full campaign still lets everyone already in it see their result.
  if (campaign.maxParticipants && campaign._count.participants >= campaign.maxParticipants) {
    return NextResponse.json(
      { error: "This campaign has reached its participant limit." },
      { status: 409 }
    );
  }

  // Both creates run inside one transaction: it's a single round trip to the
  // pooled connection instead of two, and it keeps a participant from ever
  // being created without a matching attempt if the second insert failed.
  const attempt = await prisma.$transaction(async (tx) => {
    const participant = await tx.participant.create({
      data: {
        campaignId: campaign.id,
        fullName: parsed.data.fullName.trim(),
        mobile: fullMobile,
      },
    });

    const created = await tx.attempt.create({
      data: {
        campaignId: campaign.id,
        participantId: participant.id,
        totalQuestions: isWheel ? wheelSegments.length : questionCount,
        status: "IN_PROGRESS",
      },
    });

    // Dual-Screen Spin Wheel — link this attempt to the display session the
    // customer scanned, IF that session is still validly claimed by this
    // browser (see the connect endpoint). If it's expired or was reclaimed
    // by someone else in the time this customer spent on the form, the
    // registration still succeeds exactly as above — it just silently stays
    // mobile-only, per spec section 39 (never fail a real registration
    // because display sync isn't available).
    if (isWheel && parsed.data.displaySessionId) {
      const linked = await attachAttemptToDisplaySession(tx, parsed.data.displaySessionId, campaign.id, created.id);
      if (linked) {
        await tx.attempt.update({ where: { id: created.id }, data: { displaySessionId: parsed.data.displaySessionId } });
      }
    }

    return created;
  });

  const res = NextResponse.json({ success: true, attemptId: attempt.id, type: campaign.type });
  res.cookies.set(attemptCookieName(campaign.code), attempt.id, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: ATTEMPT_COOKIE_MAX_AGE,
    path: "/",
  });
  return res;
}
