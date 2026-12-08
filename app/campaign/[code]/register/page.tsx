"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { UserRound, Phone, ArrowRight, Loader2, AlertCircle, MessageCircle, ShieldCheck } from "lucide-react";
import { useMusic } from "@/components/public/MusicProvider";

const RESEND_COOLDOWN_SECONDS = 30;

export default function RegisterPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const music = useMusic();

  const [step, setStep] = useState<"details" | "otp">("details");
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [isWheel, setIsWheel] = useState(false);
  const [otpVerificationRequired, setOtpVerificationRequired] = useState(true);
  const [cooldown, setCooldown] = useState(0);
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  // Dual-Screen Spin Wheel — set only when this page was reached via a
  // WheelDisplaySession QR scan (?display=<sessionId>). Read once on mount;
  // undefined/null for the overwhelming majority of visits, which behave
  // exactly as before with none of the logic below ever running.
  const [displaySessionId, setDisplaySessionId] = useState<string | null>(null);
  const [displayToken, setDisplayToken] = useState<string | null>(null);
  const [connectStatus, setConnectStatus] = useState<"idle" | "connecting" | "connected" | "busy" | "expired">("idle");

  useEffect(() => {
    fetch(`/api/public/campaigns/${params.code}`)
      .then((res) => res.json())
      .then((data) => {
        setIsWheel(data?.campaign?.type === "SPIN_WHEEL");
        setOtpVerificationRequired(data?.campaign?.otpVerificationRequired !== false);
      })
      .catch(() => {});
  }, [params.code]);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const display = search.get("display");
    if (!display) return;
    setDisplaySessionId(display);
    setDisplayToken(search.get("token"));
  }, []);

  useEffect(() => {
    if (!displaySessionId) return;
    let cancelled = false;

    async function tryConnect() {
      setConnectStatus("connecting");
      try {
        const res = await fetch(
          `/api/public/campaigns/${params.code}/wheel-display/${displaySessionId}/connect?token=${encodeURIComponent(displayToken || "")}`,
          { method: "POST" }
        );
        if (cancelled) return;
        if (res.ok) {
          setConnectStatus("connected");
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (data.reason === "EXPIRED_QR") {
          // This QR image was from an earlier cycle (the session has since
          // rotated to a new one) — retrying with the same stale token can
          // never succeed, unlike a genuine BUSY conflict, so stop instead
          // of looping forever and tell the customer to rescan.
          setConnectStatus("expired");
          return;
        }
        // 409 — someone else is mid-flow on this screen right now. Keep
        // quietly retrying every few seconds (spec section 18: a customer
        // who simply waits gets in automatically once it frees up) rather
        // than making them manually re-scan.
        setConnectStatus("busy");
        setTimeout(() => {
          if (!cancelled) tryConnect();
        }, 4000);
      } catch {
        if (cancelled) return;
        setConnectStatus("busy");
        setTimeout(() => {
          if (!cancelled) tryConnect();
        }, 4000);
      }
    }

    tryConnect();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displaySessionId]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  function handleMobileChange(value: string) {
    // Numbers only, max 10 digits — rejects alphabets, spaces, and special characters as typed.
    const digitsOnly = value.replace(/\D/g, "").slice(0, 10);
    setMobile(digitsOnly);
  }

  function handleOtpChange(value: string) {
    setOtp(value.replace(/\D/g, "").slice(0, 8));
  }

  async function submitRegistration() {
    const res = await fetch(`/api/public/campaigns/${params.code}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.trim(),
        mobile,
        // No token: the WhatsApp OTP verify below signs the participant in,
        // and the register route accepts that matching customer session as
        // proof of the number.
        ...(connectStatus === "connected" && displaySessionId ? { displaySessionId } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      // TEMPORARY: surfaces the server's raw error inline while we're
      // diagnosing a register-side issue — remove once confirmed fixed.
      const debugSuffix = data.debugMessage ? ` (${data.debugCode ? `${data.debugCode}: ` : ""}${data.debugMessage})` : "";
      setError((data.error || "Something went wrong. Please try again.") + debugSuffix);
      return false;
    }
    music.stop();

    // A number that has already played goes straight back to the result it
    // got the first time — same prize, same gift code, no second spin. The
    // server has already restored their attempt cookie, so the result page
    // can read it. Only someone who registered but never actually spun
    // (attemptStatus still IN_PROGRESS) carries on to the wheel below.
    if (data.returning && data.attemptStatus === "SUBMITTED") {
      router.push(`/campaign/${params.code}/result`);
      return true;
    }

    const nextPath = `/campaign/${params.code}/${data.type === "SPIN_WHEEL" ? "spin" : "quiz"}`;
    router.push(connectStatus === "connected" && displaySessionId ? `${nextPath}?display=${encodeURIComponent(displaySessionId)}` : nextPath);
    return true;
  }

  async function sendOtp() {
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!/^\d{10}$/.test(mobile)) {
      setError("Enter exactly 10 digits, numbers only.");
      return;
    }

    setSendingOtp(true);
    try {
      // Sent over WhatsApp via Pinnacle — the same route login and ticket
      // checkout use (lib/whatsapp-otp.ts). The code is checked server-side
      // on verify below.
      const res = await fetch("/api/public/auth/whatsapp-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not send the code. Please try again.");
        return;
      }
      setStep("otp");
      setOtp("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setTimeout(() => otpInputRef.current?.focus(), 50);
    } catch {
      setError("Could not send the code. Please try again.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleDetailsSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!otpVerificationRequired) {
      // OTP verification is off for this campaign — register directly with
      // the number as typed, no SMS round trip.
      setError(null);
      if (fullName.trim().length < 2) {
        setError("Please enter your full name.");
        return;
      }
      if (!/^\d{10}$/.test(mobile)) {
        setError("Enter exactly 10 digits, numbers only.");
        return;
      }
      setSendingOtp(true);
      try {
        await submitRegistration();
      } catch {
        setError("Something went wrong. Please try again.");
      } finally {
        setSendingOtp(false);
      }
      return;
    }

    await sendOtp();
  }

  async function handleOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!/^\d{4,8}$/.test(otp)) {
      setError("Enter the code exactly as sent on WhatsApp.");
      return;
    }

    setVerifying(true);
    try {
      // Verify the WhatsApp code server-side. On success this signs the
      // participant in for this (now-verified) number, and the register route
      // accepts that matching customer session as proof — so
      // submitRegistration needs no token.
      const res = await fetch("/api/public/auth/whatsapp-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, code: otp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That code is incorrect — please check and try again.");
        return;
      }
      await submitRegistration();
    } catch {
      setError("That code is incorrect — please check and try again.");
    } finally {
      setVerifying(false);
    }
  }

  function changeNumber() {
    setStep("details");
    setOtp("");
    setError(null);
  }

  // A stale QR — the display has since moved on to a new one (its token
  // rotated), so this old image/link can never connect no matter how long
  // we wait. Distinct from BUSY below: there's nothing to retry here, the
  // customer needs to look at the screen and scan the current code.
  if (displaySessionId && connectStatus === "expired") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FBF8F4] px-6 text-center">
        <AlertCircle className="h-6 w-6 text-ink-500/60" />
        <p className="mt-4 font-display text-lg font-semibold text-ink-900">This QR code is no longer active</p>
        <p className="mt-1.5 max-w-xs text-sm text-ink-500">Please scan the QR code currently shown on the screen to participate.</p>
      </div>
    );
  }

  // Spec section 18 — a second phone scanning the same display QR while
  // this one is mid-flow sees this instead of the registration form, and
  // the page keeps quietly retrying in the background (see the effect
  // above) rather than requiring a manual re-scan.
  if (displaySessionId && connectStatus === "busy") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FBF8F4] px-6 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/50" />
        <p className="mt-4 font-display text-lg font-semibold text-ink-900">Spin Wheel is currently in use</p>
        <p className="mt-1.5 max-w-xs text-sm text-ink-500">Please wait a moment — we'll connect you automatically as soon as it's free.</p>
      </div>
    );
  }

  if (displaySessionId && connectStatus === "connecting") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4]">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/50" />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md"
      >
        <div className="rounded-xl2 border border-mist-200 bg-white p-6 shadow-soft sm:p-8">
          {step === "details" ? (
            <>
              <h1 className="font-display text-xl font-semibold text-ink-900">Register to Participate</h1>
              <p className="mt-1.5 text-sm text-ink-500">
                {isWheel ? "Enter your details to spin the wheel." : "Enter your details to begin the quiz."}
                {otpVerificationRequired ? " We'll send a verification code on WhatsApp." : ""}
              </p>

              <form onSubmit={handleDetailsSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">Full Name</label>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                      autoComplete="name"
                      className="w-full rounded-xl border border-mist-200 bg-mist-50 py-3 pl-10 pr-4 text-base text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">Mobile Number</label>
                  <div className="flex items-center gap-2">
                    <span className="flex h-[48px] items-center rounded-xl border border-mist-200 bg-mist-50 px-3 text-base text-ink-600 sm:h-[46px] sm:text-sm">
                      +91
                    </span>
                    <div className="relative flex-1">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                      <input
                        value={mobile}
                        onChange={(e) => handleMobileChange(e.target.value)}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="9876543210"
                        autoComplete="tel-national"
                        className="w-full rounded-xl border border-mist-200 bg-mist-50 py-3 pl-10 pr-4 text-base tracking-wide text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-sm"
                      />
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-500/70">
                    {otpVerificationRequired
                      ? "Exactly 10 digits — we'll send a verification code on WhatsApp."
                      : "Exactly 10 digits."}
                  </p>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sendingOtp}
                  className="group flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#521B2D] py-3.5 text-base font-semibold text-white shadow-soft transition-all active:scale-[0.98] disabled:opacity-60 sm:text-sm sm:hover:bg-[#3d1321]"
                >
                  {sendingOtp ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : otpVerificationRequired ? (
                    <MessageCircle className="h-4 w-4" />
                  ) : (
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  )}
                  {otpVerificationRequired
                    ? sendingOtp
                      ? "Sending code…"
                      : "Send Verification Code"
                    : sendingOtp
                      ? "Starting…"
                      : isWheel
                        ? "Start Spin"
                        : "Start Quiz"}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-xl font-semibold text-ink-900">Enter the Code</h1>
              <p className="mt-1.5 text-sm text-ink-500">
                We sent a verification code on WhatsApp to{" "}
                <span className="text-ink-800">+91 {mobile}</span>.
              </p>

              <form onSubmit={handleOtpSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">Verification Code</label>
                  <div className="relative">
                    <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                    <input
                      ref={otpInputRef}
                      value={otp}
                      onChange={(e) => handleOtpChange(e.target.value)}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="123456"
                      autoComplete="one-time-code"
                      className="w-full rounded-xl border border-mist-200 bg-mist-50 py-3 pl-10 pr-4 text-lg tracking-[0.3em] text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-base"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={verifying}
                  className="group flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#521B2D] py-3.5 text-base font-semibold text-white shadow-soft transition-all active:scale-[0.98] disabled:opacity-60 sm:text-sm sm:hover:bg-[#3d1321]"
                >
                  {verifying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  )}
                  {verifying ? "Verifying…" : isWheel ? "Verify & Start Spin" : "Verify & Start Quiz"}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={changeNumber}
                    className="text-ink-500 underline-offset-2 transition-colors hover:text-ink-900 hover:underline"
                  >
                    Change number
                  </button>
                  <button
                    type="button"
                    onClick={sendOtp}
                    disabled={cooldown > 0 || sendingOtp}
                    className="text-ink-500 underline-offset-2 transition-colors hover:text-ink-900 hover:underline disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:no-underline"
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : sendingOtp ? "Sending…" : "Resend code"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
