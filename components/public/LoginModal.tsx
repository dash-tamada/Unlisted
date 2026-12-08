"use client";

import { useEffect, useState } from "react";
import { UnlisteddLockup } from "@/components/brand/UnlisteddLogo";
import { Phone, ShieldCheck, ArrowRight, AlertCircle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/otp-constants";

export type LoginResult = { mobile: string | null; name: string | null; isAdmin: boolean; isStaff: boolean };

const INPUT_CLASS =
  "w-full rounded-xl border border-mist-200 bg-white py-2.5 pl-10 pr-4 text-sm text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30";
const LABEL_CLASS = "mb-1.5 block text-xs font-medium text-ink-600";

export function LoginModal({
  open,
  onClose,
  onSignedIn,
}: {
  open: boolean;
  onClose: () => void;
  // Receives the login response directly so the header can update its
  // state in one shot instead of firing a second /me request right after.
  onSignedIn: (result: LoginResult) => void;
}) {
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function reset() {
    setStep("phone");
    setMobile("");
    setOtp("");
    setError(null);
    setResendIn(0);
    setBusy(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  /** Sends the OTP over WhatsApp via Pinnacle (see lib/pinnacle-whatsapp.ts),
   *  the same route the Staff login and ticket checkout use. Server returns
   *  just { success: true }; the code is checked server-side on verify. A
   *  429's rate-limit message surfaces straight to the user. */
  async function requestOtp() {
    const res = await fetch("/api/public/auth/whatsapp-otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobile }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Could not send the code. Please try again.");
    }
  }

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{10}$/.test(mobile)) {
      setError("Enter exactly 10 digits, numbers only.");
      return;
    }
    setBusy(true);
    try {
      await requestOtp();
      setStep("otp");
      setOtp("");
      setResendIn(OTP_RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resendOtp() {
    if (resendIn > 0) return;
    setError(null);
    try {
      await requestOtp();
      setResendIn(OTP_RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the code. Please try again in a moment.");
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit code we sent you.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/public/auth/whatsapp-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, code: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "That code didn't match. Check it and try again.");
        return;
      }
      reset();
      onSignedIn({ mobile: data.mobile, name: data.name ?? null, isAdmin: !!data.isAdmin, isStaff: !!data.isStaff });
    } catch {
      setError("Could not sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title="">
      <div className="flex flex-col items-center pb-1 pt-1 text-center">
        <div className="mb-4 flex flex-col items-center">
          <UnlisteddLockup title="UNLISTEDD" tagline={false} className="h-auto w-[100px] text-brand-500" />
        </div>
        <h2 className="font-display text-lg font-semibold text-ink-900">
          {step === "phone" ? "Log In / Sign Up" : "Enter the Code"}
        </h2>
        <p className="mt-1 text-sm text-ink-500">
          {step === "phone"
            ? "Sign in with your mobile number — no password needed."
            : `We sent a 6-digit code on WhatsApp to +91 ${mobile}.`}
        </p>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}

      {step === "phone" ? (
        <form onSubmit={sendOtp} className="mt-4 space-y-4">
          <div>
            <label className={LABEL_CLASS}>Mobile Number</label>
            <div className="flex items-center gap-2">
              <span className="flex h-[46px] items-center rounded-xl border border-mist-200 bg-mist-50 px-3 text-sm text-ink-600">
                +91
              </span>
              <div className="relative flex-1">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                <input
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  inputMode="numeric"
                  placeholder="9876543210"
                  autoComplete="tel-national"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>
          <Button type="submit" loading={busy} className="w-full justify-center">
            Send OTP <ArrowRight className="h-4 w-4" />
          </Button>
          <div className="flex items-center justify-center gap-1.5 pt-1 text-xs text-ink-500">
            <ShieldCheck className="h-3.5 w-3.5" /> Secure & Trusted Login
          </div>
        </form>
      ) : (
        <form onSubmit={verifyOtp} className="mt-5 space-y-4">
          <div>
            <label className={LABEL_CLASS}>Verification Code</label>
            <input
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              placeholder="123456"
              autoComplete="one-time-code"
              autoFocus
              className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-center text-lg tracking-[0.3em] text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
            />
          </div>
          <Button type="submit" loading={busy} className="w-full justify-center">
            Verify & Continue <ArrowRight className="h-4 w-4" />
          </Button>
          <div className="flex items-center justify-between pt-1 text-xs text-ink-500">
            <button
              type="button"
              onClick={() => setStep("phone")}
              className="underline-offset-2 hover:text-ink-900 hover:underline"
            >
              Change number
            </button>
            <button
              type="button"
              onClick={resendOtp}
              disabled={resendIn > 0}
              className="font-medium text-brand-600 underline-offset-2 hover:underline disabled:text-ink-500/60 disabled:no-underline"
            >
              {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend OTP"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
