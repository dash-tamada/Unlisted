"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Phone, ShieldCheck, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { UnlisteddSymbol } from "@/components/brand/UnlisteddLogo";
import { OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/otp-constants";
import { isPortalRole } from "@/lib/permissions-constants";

export default function StaffLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  // Resend cooldown for the WhatsApp code — without it an impatient tap
  // sends several messages and burns through the send quota.
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function requestOtp() {
    const res = await fetch("/api/staff/whatsapp-otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobile }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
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
    setSending(true);
    try {
      await requestOtp();
      setStep("otp");
      setOtp("");
      setResendIn(OTP_RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code. Please try again.");
    } finally {
      setSending(false);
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
    if (!/^\d{4,8}$/.test(otp)) {
      setError("Enter the code exactly as sent on WhatsApp.");
      return;
    }
    setVerifying(true);
    try {
      const res = await fetch("/api/staff/whatsapp-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, code: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      router.push(isPortalRole(data.staff?.role) ? "/admin/dashboard" : "/staff");
      router.refresh();
    } catch {
      setError("Sign in failed. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  function changeNumber() {
    setStep("phone");
    setOtp("");
    setError(null);
    setResendIn(0);
  }

  return (
    <div className="admin-ui relative flex min-h-dvh items-center justify-center overflow-hidden !bg-brand-500 px-4 py-10">
      {/* Same oversized watermark as the admin sign-in, so both doors match. */}
      <UnlisteddSymbol className="pointer-events-none absolute left-1/2 top-1/2 h-[120vh] w-auto -translate-x-1/2 -translate-y-1/2 text-white/[0.04]" />
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-[380px]"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-gold-500/60 text-gold-500">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-gold-500">Unlistedd · Staff</p>
          <h1 className="mt-2 font-statement text-3xl font-light tracking-tight text-mist-100">User Sign In</h1>
          <p className="mt-2 text-sm text-blush-300/80">
            {step === "phone"
              ? "Walk-in Desk & QR Scanner access — sign in with your mobile number."
              : `We sent a WhatsApp message with a verification code to +91 ${mobile}.`}
          </p>
        </div>

        <div className="rounded-md border border-gold-500/20 bg-white p-6 shadow-2xl shadow-black/30">
          {step === "phone" ? (
            <form onSubmit={sendOtp} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Mobile Number</label>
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
                      autoFocus
                      className="w-full rounded-xl border border-mist-200 bg-white py-2.5 pl-10 pr-4 text-sm text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {error}
                </div>
              )}

              <Button type="submit" loading={sending} className="w-full justify-center">
                Send OTP <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Verification Code</label>
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  inputMode="numeric"
                  placeholder="123456"
                  autoComplete="one-time-code"
                  autoFocus
                  className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-center text-lg tracking-[0.3em] text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-xs text-danger">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {error}
                </div>
              )}

              <Button type="submit" loading={verifying} className="w-full justify-center">
                Verify & Sign In <ArrowRight className="h-4 w-4" />
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs text-ink-500">
                <button
                  type="button"
                  onClick={changeNumber}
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
        </div>
      </motion.div>
    </div>
  );
}
