"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { motion } from "framer-motion";
import { Building2, AlertCircle, CheckCircle2, Save, Upload, User, BarChart3, ExternalLink } from "lucide-react";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

// Organization still HAS website/GST columns in the database (see
// prisma/schema.prisma and /api/organizations/me's optionalStringFields) —
// removing them here only hides the fields from this form per the Event
// Partner's request, it does not drop the columns or touch any partner's
// already-saved data. If a partner had GST details saved before this
// change, they're simply no longer shown or editable here.
type Organization = {
  id: string;
  name: string;
  logoUrl: string | null;
  contactName: string | null;
  contactMobile: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  youtubeUrl: string | null;
  supportEmail: string | null;
  supportMobile: string | null;
  defaultTermsAndConditions: string | null;
  // Event Partner Analytics — this org's OWN Meta Pixel ID, separate from
  // the platform's own pixel. See prisma/schema.prisma's doc comment on
  // Organization.metaPixelId.
  metaPixelId: string | null;
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  companySetupCompletedAt: string | null;
};

const EMPTY: Omit<Organization, "id" | "status" | "companySetupCompletedAt"> = {
  name: "",
  logoUrl: null,
  contactName: null,
  contactMobile: null,
  contactEmail: null,
  businessAddress: null,
  city: null,
  state: null,
  pincode: null,
  instagramUrl: null,
  facebookUrl: null,
  youtubeUrl: null,
  supportEmail: null,
  supportMobile: null,
  defaultTermsAndConditions: null,
  metaPixelId: null,
};

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-ink-600">
        {label} {required && <span className="text-danger">*</span>}
      </label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

/** The Event Partner / Partner Admin's own Settings page content — spec
 *  sections 2 (First Login - Company Setup) and 17 (Company Settings). One
 *  form serves both: the same fields, the same Save action, whether this is
 *  the very first save (which unlocks event creation — see
 *  organization.companySetupCompletedAt in the API route) or an update to
 *  an already-complete profile. Nothing here is platform-wide — this only
 *  ever reads/writes the signed-in actor's OWN organization
 *  (/api/organizations/me), never another partner's. */
export function CompanySettingsPanel() {
  const [org, setOrg] = useState<Organization | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function load() {
    fetch("/api/organizations/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.organization) {
          setOrg(d.organization);
          setForm({
            name: d.organization.name || "",
            logoUrl: d.organization.logoUrl,
            contactName: d.organization.contactName,
            contactMobile: d.organization.contactMobile,
            contactEmail: d.organization.contactEmail,
            businessAddress: d.organization.businessAddress,
            city: d.organization.city,
            state: d.organization.state,
            pincode: d.organization.pincode,
            instagramUrl: d.organization.instagramUrl,
            facebookUrl: d.organization.facebookUrl,
            youtubeUrl: d.organization.youtubeUrl,
            supportEmail: d.organization.supportEmail,
            supportMobile: d.organization.supportMobile,
            defaultTermsAndConditions: d.organization.defaultTermsAndConditions,
            metaPixelId: d.organization.metaPixelId,
          });
        }
      })
      .finally(() => setLoaded(true));
  }

  useEffect(() => {
    load();
  }, []);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleLogoUpload(file: File) {
    setUploadingLogo(true);
    setError(null);
    try {
      const blob = await upload(`organizations/${org?.id ?? "logo"}/logo-${file.name}`, file, {
        access: "public",
        // Shared, non-org-scoped upload-token endpoint — see the doc
        // comment on that route for why it's safe for a partner to use.
        handleUploadUrl: "/api/advertisements/upload",
      });
      set("logoUrl", blob.url);
    } catch {
      setError("Could not upload the logo. Please try again.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSave() {
    setError(null);
    if (form.name.trim().length < 2) return setError("Enter your company/organization name.");
    if (!form.contactName?.trim()) return setError("Enter a contact person name.");
    if (!form.contactMobile?.trim()) return setError("Enter a contact mobile number.");
    if (!form.contactEmail?.trim()) return setError("Enter a contact email address.");
    if (!form.businessAddress?.trim()) return setError("Enter your business address.");
    if (!form.city?.trim()) return setError("Enter your city.");
    if (!form.state?.trim()) return setError("Enter your state.");
    if (!form.pincode?.trim()) return setError("Enter your pincode.");
    if (form.metaPixelId?.trim() && !/^\d{5,20}$/.test(form.metaPixelId.trim())) {
      return setError("Meta Pixel ID must be numbers only — find it in Meta Events Manager -> Data Sources -> your Pixel.");
    }

    setSaving(true);
    try {
      const res = await fetch("/api/organizations/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save your company profile.");
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      load();
    } catch {
      setError("Could not save your company profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) {
    return <div className="py-20 text-center text-sm text-ink-500">Loading…</div>;
  }

  const setupIncomplete = org && !org.companySetupCompletedAt;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Settings</h1>
        <p className="mt-1 text-sm text-ink-500">Your company profile and event defaults.</p>
      </div>

      {setupIncomplete && (
        <div className="flex items-start gap-2 rounded-xl bg-gold-400/10 px-4 py-3 text-sm text-ink-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          Complete your company profile below to unlock event creation.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-ink-500" />
            Company Profile
          </CardTitle>
        </CardHeader>
        <CardBody>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-mist-200 bg-mist-50">
                {form.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.logoUrl} alt="Company logo" className="h-full w-full object-contain" />
                ) : (
                  <Building2 className="h-6 w-6 text-ink-300" />
                )}
              </div>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLogoUpload(f);
                  }}
                />
                <Button type="button" variant="secondary" size="sm" loading={uploadingLogo} onClick={() => fileRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" /> Upload Logo
                </Button>
              </div>
            </div>

            <Field label="Company / Organization Name" value={form.name} onChange={(v) => set("name", v)} required />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Contact Person Name" value={form.contactName || ""} onChange={(v) => set("contactName", v)} required />
              <Field label="Mobile Number" value={form.contactMobile || ""} onChange={(v) => set("contactMobile", v)} placeholder="9876543210" required />
            </div>
            <Field label="Email Address" value={form.contactEmail || ""} onChange={(v) => set("contactEmail", v)} placeholder="you@company.com" required />
            <Field label="Business Address" value={form.businessAddress || ""} onChange={(v) => set("businessAddress", v)} required />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="City" value={form.city || ""} onChange={(v) => set("city", v)} required />
              <Field label="State" value={form.state || ""} onChange={(v) => set("state", v)} required />
              <Field label="Pincode" value={form.pincode || ""} onChange={(v) => set("pincode", v)} required />
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-4 w-4 text-ink-500" />
            Optional Details
          </CardTitle>
        </CardHeader>
        <CardBody>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Instagram" value={form.instagramUrl || ""} onChange={(v) => set("instagramUrl", v)} placeholder="https://instagram.com/…" />
            <Field label="Facebook" value={form.facebookUrl || ""} onChange={(v) => set("facebookUrl", v)} placeholder="https://facebook.com/…" />
            <Field label="YouTube" value={form.youtubeUrl || ""} onChange={(v) => set("youtubeUrl", v)} placeholder="https://youtube.com/…" />
            <Field label="Support Email" value={form.supportEmail || ""} onChange={(v) => set("supportEmail", v)} />
            <Field label="Support Mobile Number" value={form.supportMobile || ""} onChange={(v) => set("supportMobile", v)} />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Event Defaults</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-3 text-xs text-ink-500">
            Default Terms &amp; Conditions text you can paste into a new event when you create it. Your support email and
            support mobile above already double as this event&apos;s defaults for those.
          </p>
          <textarea
            value={form.defaultTermsAndConditions || ""}
            onChange={(e) => set("defaultTermsAndConditions", e.target.value)}
            placeholder="Default Terms & Conditions for your events…"
            rows={5}
            className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-ink-500" />
            Analytics &amp; Tracking
          </CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-3 text-xs text-ink-500">
            Add your own Meta (Facebook/Instagram) Pixel ID to track visitors and ticket-checkout conversions for your
            events in your own Meta Ads/Events Manager account — separate from and in addition to this platform&apos;s
            own analytics. Leave blank if you don&apos;t run your own Meta ad campaigns.
          </p>
          <Field
            label="Meta Pixel ID"
            value={form.metaPixelId || ""}
            onChange={(v) => set("metaPixelId", v.replace(/[^\d]/g, ""))}
            placeholder="e.g. 1234567890123456"
          />
          <a
            href="https://business.facebook.com/events_manager2/list/pixel/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
          >
            Find your Pixel ID in Meta Events Manager <ExternalLink className="h-3 w-3" />
          </a>
        </CardBody>
      </Card>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </motion.div>
      )}

      <Button onClick={handleSave} loading={saving} variant={saved ? "secondary" : "primary"} className="w-full justify-center">
        {saved ? (
          <>
            <CheckCircle2 className="h-4 w-4" /> Saved
          </>
        ) : (
          <>
            <Save className="h-4 w-4" /> Save Company Profile
          </>
        )}
      </Button>
    </div>
  );
}
