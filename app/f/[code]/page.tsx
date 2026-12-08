"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertCircle, ArrowRight, CheckCircle2, Gift, Loader2, MessageCircle, Phone, Upload, X,
} from "lucide-react";

// The participant-facing registration form, reached by the shareable link
// and the printed QR — /f/<code>.
//
// Styled to match the existing public campaign screens (see
// app/campaign/[code]/register/page.tsx): the same #FBF8F4 ground, the same
// rounded-xl2 white card with shadow-soft, the same +91 chip on the mobile
// field and the same #521B2D primary button — so a participant who scans a
// form QR and a participant who scans a quiz QR are visibly in one product.

type Field = { id: string; label: string; type: "TEXT" | "NUMBER" | "LINK" | "IMAGE"; required: boolean };

type PublicForm = {
  name: string;
  code: string;
  expired: boolean;
  expiresAt: string | null;
  otpRequired: boolean;
  logo: { enabled: boolean; url: string | null };
  background: { enabled: boolean; webUrl: string | null; mobileUrl: string | null };
  fields: Field[];
};

const INPUT_CLASS =
  "w-full rounded-xl border border-mist-200 bg-mist-50 px-4 py-3 text-base text-ink-900 placeholder:text-ink-500/40 transition-colors focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/30 sm:text-sm";

export default function PublicFormPage() {
  const params = useParams<{ code: string }>();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string | null; luckyDraw: { name: string; url: string } | null } | null>(null);

  useEffect(() => {
    fetch(`/api/public/forms/${params.code}`)
      .then(async (r) => {
        if (r.status === 404) {
          setNotFound(true);
          return null;
        }
        return r.json();
      })
      .then((d) => d?.form && setForm(d.form))
      .catch(() => setNotFound(true));
  }, [params.code]);

  const setValue = useCallback((id: string, value: string) => {
    setValues((v) => ({ ...v, [id]: value }));
  }, []);

  async function sendOtp() {
    setSendingOtp(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/forms/${params.code}/otp`, {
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
      const res = await fetch(`/api/public/forms/${params.code}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, otp, values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not submit the form.");
        return;
      }
      setDone({ message: data.message ?? null, luckyDraw: data.luckyDraw ?? null });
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
  if (!form) {
    return (
      <Shell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-ink-500/50" />
      </Shell>
    );
  }
  if (form.expired) {
    return (
      <Shell logo={form.logo} background={form.background}>
        <AlertCircle className="mx-auto h-6 w-6 text-ink-500/60" />
        <h1 className="mt-4 text-center font-display text-xl font-semibold text-ink-900">{form.name}</h1>
        <p className="mt-1.5 text-center text-sm text-ink-500">
          This form is closed and is no longer accepting responses.
        </p>
      </Shell>
    );
  }
  if (done) {
    return (
      <Shell logo={form.logo} background={form.background}>
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
          <h1 className="mt-4 font-display text-xl font-semibold text-ink-900">Thanks!</h1>
          <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink-500">
            {done.message || "Your response has been recorded."}
          </p>
        </div>

        {done.luckyDraw && (
          <div className="mt-6 rounded-xl border border-mist-200 bg-mist-50 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <Gift className="h-4 w-4 text-ink-500" /> You&apos;re in the lucky draw
            </p>
            <p className="mt-1 text-xs text-ink-500">
              Follow it here — the prizes, how many people are in, and the winners once it&apos;s done.
            </p>
            <a
              href={done.luckyDraw.url}
              className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#521B2D] py-3.5 text-base font-semibold text-white shadow-soft transition-all active:scale-[0.98] sm:text-sm sm:hover:bg-[#3d1321]"
            >
              <Gift className="h-4 w-4" /> Open Lucky Draw
            </a>
          </div>
        )}
      </Shell>
    );
  }

  const canSubmit =
    /^\d{10}$/.test(mobile) &&
    (!form.otpRequired || otp.trim()) &&
    form.fields.every((f) => !f.required || (values[f.id] ?? "").trim());

  return (
    <Shell logo={form.logo} background={form.background}>
      <h1 className="font-display text-xl font-semibold text-ink-900">{form.name}</h1>
      <p className="mt-1.5 text-sm text-ink-500">
        Fill this in to register.
        {form.otpRequired ? " We'll text a verification code to your phone." : ""}
      </p>

      <div className="mt-6 space-y-4">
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
              {field.label || "Untitled field"}
              {field.required && <span className="text-danger"> *</span>}
            </label>
            {field.type === "IMAGE" ? (
              <ImageField
                code={params.code}
                fieldId={field.id}
                url={values[field.id] || ""}
                onChange={(url) => setValue(field.id, url)}
              />
            ) : (
              <input
                value={values[field.id] ?? ""}
                onChange={(e) => setValue(field.id, e.target.value)}
                inputMode={field.type === "NUMBER" ? "decimal" : field.type === "LINK" ? "url" : "text"}
                placeholder={field.type === "LINK" ? "https://…" : ""}
                className={INPUT_CLASS}
              />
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
          {submitting ? "Submitting…" : "Submit"}
        </button>
      </div>
    </Shell>
  );
}

/** Same page frame as the public campaign screens. Background art, when the
 *  organiser set it, sits under the card as two layers — the mobile image
 *  below the sm breakpoint, the web one above it — so neither is squeezed
 *  into the other's aspect ratio. */
function Shell({
  children,
  logo,
  background,
}: {
  children: React.ReactNode;
  logo?: PublicForm["logo"];
  background?: PublicForm["background"];
}) {
  const web = background?.enabled ? background.webUrl : null;
  const mobile = background?.enabled ? background.mobileUrl : null;

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[#FBF8F4] px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {(web || mobile) && (
        <>
          {mobile && (
            <div className="absolute inset-0 bg-cover bg-center sm:hidden" style={{ backgroundImage: `url(${mobile})` }} />
          )}
          {web && (
            <div className="absolute inset-0 hidden bg-cover bg-center sm:block" style={{ backgroundImage: `url(${web})` }} />
          )}
          <div className="absolute inset-0 bg-ink-900/25" />
        </>
      )}

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md"
      >
        {logo?.enabled && logo.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo.url} alt="" className="mx-auto mb-5 h-14 w-auto object-contain" />
        )}
        <div className="rounded-xl2 border border-mist-200 bg-white p-6 shadow-soft sm:p-8">{children}</div>
      </motion.div>
    </div>
  );
}

function ImageField({
  code,
  fieldId,
  url,
  onChange,
}: {
  code: string;
  fieldId: string;
  url: string;
  onChange: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("fieldId", fieldId);
      body.append("file", file);
      const res = await fetch(`/api/public/forms/${code}/upload`, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setError(data.error || "Upload failed.");
        return;
      }
      onChange(data.url);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      {url ? (
        <div className="relative overflow-hidden rounded-xl border border-mist-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="h-40 w-full object-cover" />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-2 top-2 rounded-lg bg-ink-900/70 p-1.5 text-white"
            aria-label="Remove image"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-mist-300 bg-mist-50 text-xs text-ink-500 transition-colors hover:bg-white disabled:opacity-50"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? "Uploading…" : "Upload an image"}
        </button>
      )}
      {error && <p className="mt-1.5 text-[11px] text-danger">{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/jpg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
        }}
      />
    </div>
  );
}
