"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, MessageCircle, Phone, Star } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";

// The ticket-purchaser-facing feedback form, reached by the WhatsApp invite
// link sent from the admin "Feedback & Messages" tab — /feedback/<campaign
// code>. Styled to match app/f/[code]/page.tsx (the existing public
// registration form) for the same card/#FBF8F4-ground/+91-chip/#521B2D-button
// look, plus the common StorefrontHeader (see app/orders/[id]/page.tsx,
// which added the same header for the same "this should look like the rest
// of the site" reason) since this page is reached by an existing ticket
// holder, not a first-time visitor.

type FieldType = "TEXT" | "RATING" | "SINGLE_CHOICE" | "MULTI_CHOICE";
type Field = { id: string; label: string; type: FieldType; required: boolean; options?: string[] };

type PublicFeedbackForm = {
  eventName: string;
  title: string;
  description: string | null;
  otpRequired: boolean;
  fields: Field[];
};

const INPUT_CLASS =
  "w-full rounded-xl border border-mist-200 bg-mist-50 px-4 py-3 text-base text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-sm";

type AnswerValue = string | string[];

export default function PublicFeedbackPage() {
  const params = useParams<{ code: string }>();
  const [form, setForm] = useState<PublicFeedbackForm | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [closed, setClosed] = useState(false);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch(`/api/public/feedback/${params.code}`)
      .then(async (r) => {
        if (r.status === 404) {
          setNotFound(true);
          return null;
        }
        if (r.status === 410) {
          setClosed(true);
          return null;
        }
        return r.json();
      })
      .then((d) => d?.form && setForm(d.form))
      .catch(() => setNotFound(true));
  }, [params.code]);

  const setAnswer = useCallback((id: string, value: AnswerValue) => {
    setAnswers((a) => ({ ...a, [id]: value }));
  }, []);

  function toggleMultiOption(id: string, option: string) {
    setAnswers((a) => {
      const current = Array.isArray(a[id]) ? (a[id] as string[]) : [];
      const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
      return { ...a, [id]: next };
    });
  }

  async function sendOtp() {
    setSendingOtp(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/feedback/${params.code}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not send the code.");
        return;
      }
      setOtpSent(true);
    } finally {
      setSendingOtp(false);
    }
  }

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/feedback/${params.code}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, otp, answers }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not submit your feedback.");
        return;
      }
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (notFound) {
    return (
      <Shell>
        <AlertCircle className="mx-auto h-6 w-6 text-ink-500/60" />
        <p className="mt-4 text-center font-display text-lg font-semibold text-ink-900">This form doesn&apos;t exist</p>
        <p className="mt-1.5 text-center text-sm text-ink-500">Check the link and try again.</p>
      </Shell>
    );
  }
  if (closed) {
    return (
      <Shell>
        <AlertCircle className="mx-auto h-6 w-6 text-ink-500/60" />
        <p className="mt-4 text-center font-display text-lg font-semibold text-ink-900">This form is closed</p>
        <p className="mt-1.5 text-center text-sm text-ink-500">It&apos;s no longer accepting responses.</p>
      </Shell>
    );
  }
  if (!form) {
    return (
      <Shell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-ink-500/50" />
      </Shell>
    );
  }
  if (done) {
    return (
      <Shell>
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
          <h1 className="mt-4 font-display text-xl font-semibold text-ink-900">Thanks for your feedback!</h1>
          <p className="mt-1.5 text-sm text-ink-500">
            We appreciate you taking the time to tell us about {form.eventName}.
          </p>
        </div>
      </Shell>
    );
  }

  const canSubmit =
    /^\d{10}$/.test(mobile) &&
    (!form.otpRequired || otp.trim()) &&
    form.fields.every((f) => {
      if (!f.required) return true;
      if (f.type === "MULTI_CHOICE") return Array.isArray(answers[f.id]) && (answers[f.id] as string[]).length > 0;
      return typeof answers[f.id] === "string" && (answers[f.id] as string).trim();
    });

  return (
    <Shell>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-500/70">{form.eventName}</p>
      <h1 className="mt-1 font-display text-xl font-semibold text-ink-900">{form.title}</h1>
      {form.description && <p className="mt-1.5 text-sm text-ink-500">{form.description}</p>}

      <div className="mt-6 space-y-5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">
            Mobile Number <span className="text-danger">*</span>
          </label>
          <div className="flex items-center gap-2">
            <span className="flex h-[48px] items-center rounded-xl border border-mist-200 bg-mist-50 px-3 text-base text-ink-600 sm:h-[46px] sm:text-sm">
              +91
            </span>
            <div className="relative flex-1">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="9876543210"
                autoComplete="tel-national"
                className="w-full rounded-xl border border-mist-200 bg-mist-50 py-3 pl-10 pr-4 text-base tracking-wide text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {form.otpRequired && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">
              Verification Code <span className="text-danger">*</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                inputMode="numeric"
                placeholder="6-digit code"
                className={`${INPUT_CLASS} flex-1`}
              />
              <button
                type="button"
                onClick={sendOtp}
                disabled={!/^\d{10}$/.test(mobile) || sendingOtp}
                className="flex h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-mist-200 bg-mist-50 px-4 text-xs font-semibold text-ink-700 transition-colors hover:bg-white disabled:opacity-50 sm:h-[46px]"
              >
                {sendingOtp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                {sendingOtp ? "Sending…" : otpSent ? "Resend" : "Send Code"}
              </button>
            </div>
            {otpSent && <p className="mt-1.5 text-[11px] text-ink-500/70">Code sent to +91 {mobile}.</p>}
          </div>
        )}

        {form.fields.map((field) => (
          <div key={field.id}>
            <label className="mb-1.5 block text-xs font-medium text-ink-600">
              {field.label || "Untitled question"}
              {field.required && <span className="text-danger"> *</span>}
            </label>

            {field.type === "TEXT" && (
              <textarea
                value={(answers[field.id] as string) ?? ""}
                onChange={(e) => setAnswer(field.id, e.target.value)}
                rows={3}
                className={`${INPUT_CLASS} resize-none`}
              />
            )}

            {field.type === "RATING" && (
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => {
                  const selected = Number(answers[field.id] || 0) >= n;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAnswer(field.id, String(n))}
                      aria-label={`${n} star${n === 1 ? "" : "s"}`}
                      className="p-1"
                    >
                      <Star
                        className={`h-7 w-7 transition-colors ${selected ? "fill-gold-400 text-gold-400" : "text-mist-300"}`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {field.type === "SINGLE_CHOICE" && (
              <div className="space-y-2">
                {(field.options || []).map((opt) => (
                  <label
                    key={opt}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-mist-200 bg-mist-50 px-3.5 py-2.5 text-sm text-ink-800 transition-colors has-[:checked]:border-brand-400 has-[:checked]:bg-white"
                  >
                    <input
                      type="radio"
                      name={field.id}
                      checked={answers[field.id] === opt}
                      onChange={() => setAnswer(field.id, opt)}
                      className="h-4 w-4 text-brand-600 focus:ring-brand-400"
                    />
                    {opt}
                  </label>
                ))}
              </div>
            )}

            {field.type === "MULTI_CHOICE" && (
              <div className="space-y-2">
                {(field.options || []).map((opt) => {
                  const picked = Array.isArray(answers[field.id]) && (answers[field.id] as string[]).includes(opt);
                  return (
                    <label
                      key={opt}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-mist-200 bg-mist-50 px-3.5 py-2.5 text-sm text-ink-800 transition-colors has-[:checked]:border-brand-400 has-[:checked]:bg-white"
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        onChange={() => toggleMultiOption(field.id, opt)}
                        className="h-4 w-4 rounded text-brand-600 focus:ring-brand-400"
                      />
                      {opt}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        ))}

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}

        <button
          onClick={submit}
          disabled={!canSubmit || submitting}
          className="group flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#521B2D] py-3.5 text-base font-semibold text-white shadow-soft transition-all active:scale-[0.98] disabled:opacity-60 sm:text-sm sm:hover:bg-[#3d1321]"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
          )}
          {submitting ? "Submitting…" : "Submit Feedback"}
        </button>
      </div>
    </Shell>
  );
}

/** Same page frame as app/f/[code]/page.tsx, minus the logo/background
 *  theming (this form has no per-organiser art step in its builder) but
 *  with the common StorefrontHeader above the card, since a feedback link
 *  always lands an existing ticket buyer, not a first-time visitor. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#FBF8F4]">
      <StorefrontHeader />
      <div className="flex items-center justify-center px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          <div className="rounded-xl2 border border-mist-200 bg-white p-6 shadow-soft sm:p-8">{children}</div>
        </motion.div>
      </div>
    </div>
  );
}
