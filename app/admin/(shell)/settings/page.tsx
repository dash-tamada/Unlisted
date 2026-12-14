"use client";

import { useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { motion } from "framer-motion";
import { KeyRound, Mail, Lock, CheckCircle2, AlertCircle, Share2, Facebook, Twitter, Instagram, Youtube, Linkedin, Globe, Save, Check, FileText } from "lucide-react";
import { Card, CardHeader, CardTitle, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { PlatformGstSettings } from "@/components/admin/PlatformGstSettings";
import { PlatformRefundSettings } from "@/components/admin/PlatformRefundSettings";
import { PlatformWhatsAppSettings } from "@/components/admin/PlatformWhatsAppSettings";
import { CompanySettingsPanel } from "@/components/admin/CompanySettingsPanel";
import { SITE_PAGE_DEFAULTS } from "@/lib/site-page-defaults";

type SocialLinks = {
  facebookUrl: string;
  twitterUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
};

const EMPTY_SOCIAL_LINKS: SocialLinks = {
  facebookUrl: "",
  twitterUrl: "",
  instagramUrl: "",
  youtubeUrl: "",
  linkedinUrl: "",
  websiteUrl: "",
};

type SitePages = {
  aboutContent: string;
  contactContent: string;
  privacyContent: string;
  refundPolicyContent: string;
  cancellationPolicyContent: string;
  termsContent: string;
};

// Fields start from the same default text the public pages fall back to
// (lib/site-page-defaults.ts), so an admin edits the live wording instead of
// a blank box. A field left empty also shows that default on the site.
const EMPTY_SITE_PAGES: SitePages = { ...SITE_PAGE_DEFAULTS };

export default function SettingsPage() {
  const { data: session } = useSession();
  // The mobile+OTP StaffUser session (Event Partner/Partner Admin) isn't a
  // NextAuth session, so useSession() above returns nothing for it — this
  // is the one check that works for all three admin session kinds (see
  // app/api/admin/session/route.ts). null = still loading, so the platform
  // view (below) never flashes before this resolves.
  const [portalKind, setPortalKind] = useState<"platform" | "partner" | null>(null);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((r) => r.json())
      .then((d) => setPortalKind(d.kind === "partner" ? "partner" : "platform"))
      .catch(() => setPortalKind("platform"));
  }, []);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const [social, setSocial] = useState<SocialLinks>(EMPTY_SOCIAL_LINKS);
  const [socialLoaded, setSocialLoaded] = useState(false);
  const [socialSaving, setSocialSaving] = useState(false);
  const [socialSaved, setSocialSaved] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);

  const [pages, setPages] = useState<SitePages>(EMPTY_SITE_PAGES);
  const [pagesLoaded, setPagesLoaded] = useState(false);
  const [pagesSaving, setPagesSaving] = useState(false);
  const [pagesSaved, setPagesSaved] = useState(false);
  const [pagesError, setPagesError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings/social")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) {
          setSocial({
            facebookUrl: data.settings.facebookUrl || "",
            twitterUrl: data.settings.twitterUrl || "",
            instagramUrl: data.settings.instagramUrl || "",
            youtubeUrl: data.settings.youtubeUrl || "",
            linkedinUrl: data.settings.linkedinUrl || "",
            websiteUrl: data.settings.websiteUrl || "",
          });
        }
      })
      .finally(() => setSocialLoaded(true));

    fetch("/api/settings/pages")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) {
          setPages({
            aboutContent: data.settings.aboutContent || SITE_PAGE_DEFAULTS.aboutContent,
            contactContent: data.settings.contactContent || SITE_PAGE_DEFAULTS.contactContent,
            privacyContent: data.settings.privacyContent || SITE_PAGE_DEFAULTS.privacyContent,
            refundPolicyContent: data.settings.refundPolicyContent || SITE_PAGE_DEFAULTS.refundPolicyContent,
            cancellationPolicyContent: data.settings.cancellationPolicyContent || SITE_PAGE_DEFAULTS.cancellationPolicyContent,
            termsContent: data.settings.termsContent || SITE_PAGE_DEFAULTS.termsContent,
          });
        }
      })
      .finally(() => setPagesLoaded(true));
  }, []);

  async function handleSocialSave() {
    setSocialError(null);
    setSocialSaving(true);
    try {
      const res = await fetch("/api/settings/social", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(social),
      });
      const data = await res.json();
      if (!res.ok) {
        setSocialError(data.error || "Could not save social links.");
        return;
      }
      setSocialSaved(true);
      setTimeout(() => setSocialSaved(false), 2000);
    } catch {
      setSocialError("Could not save social links. Please try again.");
    } finally {
      setSocialSaving(false);
    }
  }

  async function handlePagesSave() {
    setPagesError(null);
    setPagesSaving(true);
    try {
      const res = await fetch("/api/settings/pages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pages),
      });
      const data = await res.json();
      if (!res.ok) {
        setPagesError(data.error || "Could not save page content.");
        return;
      }
      setPagesSaved(true);
      setTimeout(() => setPagesSaved(false), 2000);
    } catch {
      setPagesError("Could not save page content. Please try again.");
    } finally {
      setPagesSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError("Enter your current password to confirm this change.");
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    if (!newEmail.trim() && !newPassword) {
      setError("Enter a new email or new password to update.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/admin/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newEmail: newEmail.trim() || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not update your account.");
        return;
      }
      setSuccess(true);
      // Credentials changed — sign out so the next login uses the new ones.
      setTimeout(() => {
        signOut({ callbackUrl: "/admin/login" });
      }, 1800);
    } finally {
      setLoading(false);
    }
  }

  if (portalKind === null) {
    return <div className="py-20 text-center text-sm text-ink-500">Loading…</div>;
  }
  if (portalKind === "partner") {
    return <CompanySettingsPanel />;
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Account Settings</h1>
        <p className="mt-1 text-sm text-ink-500">Update the email and password used to sign in to this admin panel.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-ink-500" />
            Login Credentials
          </CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-5 text-sm text-ink-500">
            Currently signed in as <span className="font-medium text-ink-900">{session?.user?.email}</span>
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">New email address</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={session?.user?.email || "you@company.com"}
                  className="pl-10"
                />
              </div>
              <p className="mt-1 text-xs text-ink-500">Leave blank to keep your current email.</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">New password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current"
                    className="pl-10"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">Confirm new password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="pl-10"
                    disabled={!newPassword}
                  />
                </div>
              </div>
            </div>
            <p className="-mt-2 text-xs text-ink-500">At least 8 characters, if you're changing it.</p>

            <div className="border-t border-mist-200 pt-4">
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Current password</label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Required to confirm this change"
                  className="pl-10"
                />
              </div>
            </div>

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

            {success && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 rounded-xl bg-success/10 px-3.5 py-3 text-sm text-success"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                Credentials updated. Signing you out so you can log back in with your new details…
              </motion.div>
            )}

            <Button type="submit" loading={loading} disabled={success} className="w-full justify-center">
              Save Changes
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-ink-500" />
            Social Links
          </CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-5 text-sm text-ink-500">
            Shown as icons in the footer on every public page. Leave a field blank to hide that icon — nothing
            shows until you add at least one link.
          </p>

          {!socialLoaded ? (
            <p className="text-sm text-ink-500">Loading…</p>
          ) : (
            <div className="space-y-4">
              {(
                [
                  { key: "facebookUrl", label: "Facebook", icon: Facebook, placeholder: "https://facebook.com/yourpage" },
                  { key: "twitterUrl", label: "X (Twitter)", icon: Twitter, placeholder: "https://x.com/yourhandle" },
                  { key: "instagramUrl", label: "Instagram", icon: Instagram, placeholder: "https://instagram.com/yourhandle" },
                  { key: "youtubeUrl", label: "YouTube", icon: Youtube, placeholder: "https://youtube.com/@yourchannel" },
                  { key: "linkedinUrl", label: "LinkedIn", icon: Linkedin, placeholder: "https://linkedin.com/company/yourcompany" },
                  { key: "websiteUrl", label: "Website", icon: Globe, placeholder: "https://yourdomain.com" },
                ] as const
              ).map(({ key, label, icon: Icon, placeholder }) => (
                <div key={key}>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">{label}</label>
                  <div className="relative">
                    <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
                    <Input
                      value={social[key]}
                      onChange={(e) => setSocial((s) => ({ ...s, [key]: e.target.value }))}
                      placeholder={placeholder}
                      className="pl-10"
                    />
                  </div>
                </div>
              ))}

              {socialError && (
                <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-sm text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {socialError}
                </div>
              )}

              <Button onClick={handleSocialSave} loading={socialSaving} variant={socialSaved ? "secondary" : "primary"} className="w-full justify-center">
                {socialSaved ? (
                  <>
                    <Check className="h-4 w-4" /> Saved
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save Social Links
                  </>
                )}
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-ink-500" />
            Site Pages
          </CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-5 text-sm text-ink-500">
            Content for the About, Contact, Privacy, Refund Policy, Cancellation Policy, and Terms &amp; Conditions
            pages linked from the public site&apos;s footer. Plain text — line breaks are preserved. Leave a field
            blank to show a placeholder message on that page.
          </p>

          {!pagesLoaded ? (
            <p className="text-sm text-ink-500">Loading…</p>
          ) : (
            <div className="space-y-4">
              {(
                [
                  { key: "aboutContent", label: "About", placeholder: "Tell visitors who UNLISTEDD is…" },
                  { key: "contactContent", label: "Contact", placeholder: "Email, phone, address, or a contact form link…" },
                  { key: "privacyContent", label: "Privacy", placeholder: "Your privacy policy text…" },
                  { key: "refundPolicyContent", label: "Refund Policy", placeholder: "Explain when and how refunds are issued…" },
                  {
                    key: "cancellationPolicyContent",
                    label: "Cancellation Policy",
                    placeholder: "Explain how and until when a booking can be cancelled…",
                  },
                  {
                    key: "termsContent",
                    label: "Terms & Conditions",
                    placeholder: "Your terms of service — ticket purchase, entry, liability, etc…",
                  },
                ] as const
              ).map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">{label}</label>
                  <textarea
                    value={pages[key]}
                    onChange={(e) => setPages((p) => ({ ...p, [key]: e.target.value }))}
                    placeholder={placeholder}
                    rows={5}
                    className="w-full resize-none rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                  />
                </div>
              ))}

              {pagesError && (
                <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-3 text-sm text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {pagesError}
                </div>
              )}

              <Button onClick={handlePagesSave} loading={pagesSaving} variant={pagesSaved ? "secondary" : "primary"} className="w-full justify-center">
                {pagesSaved ? (
                  <>
                    <Check className="h-4 w-4" /> Saved
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save Site Pages
                  </>
                )}
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Platform-wide GST identity and tax defaults. Self-contained (loads
          and saves through /api/settings/gst) so it doesn't add to this
          page's already-long state block. */}
      <PlatformGstSettings />

      {/* Cancellation/refund gateway-fee deduction — same singleton-row
          settings pattern as GST above. */}
      <PlatformRefundSettings />

      {/* Custom Message WhatsApp cost tracking — same singleton-row
          settings pattern as GST/Refunds above. */}
      <PlatformWhatsAppSettings />
    </div>
  );
}
