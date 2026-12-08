"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Camera, Check, LogIn, Phone, User, AlertCircle, Loader2 } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { LoginModal } from "@/components/public/LoginModal";
import { Footer } from "@/components/public/Footer";
import { cn } from "@/lib/cn";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";

type Profile = {
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  mobile: string;
  /** Blob path prefix this account is allowed to upload under — issued by
   *  the server, since the browser can't see its own session id. */
  photoUploadPrefix: string;
};

// Matches PROFILE_PHOTO_MAX_BYTES in the upload-token route. Checked here
// too so an oversized file is refused instantly, with a sentence that names
// the limit, rather than after a slow upload fails on the server.
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export default function AccountPage() {
  const [query, setQuery] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/public/auth/profile");
      if (res.status === 401) {
        setSignedIn(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setSignedIn(true);
        setError(data.error || "Could not load your profile.");
        return;
      }
      setSignedIn(true);
      setProfile(data.profile);
      setName(data.profile.name ?? "");
      setEmail(data.profile.email ?? "");
    } catch {
      setError("Could not load your profile.");
      setSignedIn(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/public/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save your profile.");
        return;
      }
      setProfile(data.profile);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Could not save your profile. Please check your connection.");
    } finally {
      setSaving(false);
    }
  }

  // The photo saves on its own the moment the upload lands, rather than
  // waiting for the Save button — picking a picture and watching it appear
  // is the whole interaction, and leaving it in an unsaved state invites
  // people to navigate away and lose it.
  async function handlePhoto(file: File) {
    setError(null);
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError("Choose a JPG or PNG image.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError("That image is larger than 2MB — choose a smaller one.");
      return;
    }

    if (!profile) return;

    setUploading(true);
    try {
      // Straight to Blob storage; only the token exchange touches our API.
      // The prefix must match what the token route will sign, and the token
      // route adds a random suffix — so replacing a photo yields a fresh URL
      // rather than a stale CDN-cached copy of the old one.
      const ext = file.type === "image/png" ? "png" : "jpg";
      const blob = await upload(`${profile.photoUploadPrefix}photo.${ext}`, file, {
        access: "public",
        handleUploadUrl: "/api/public/auth/profile/upload-token",
      });

      const res = await fetch("/api/public/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl: blob.url }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Uploaded, but could not save the photo.");
        return;
      }
      setProfile(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload that photo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    setError(null);
    setUploading(true);
    try {
      const res = await fetch("/api/public/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl: "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not remove the photo.");
        return;
      }
      setProfile(data.profile);
    } finally {
      setUploading(false);
    }
  }

  return (
    // Theme tokens, matching My Bookings. This page used to hardcode the
    // cream backdrop and the ink/mist palette, which belongs to /admin and
    // never responds to the storefront's light/dark switch — so on a phone
    // it stayed cream while every other public page went dark.
    <div className="relative min-h-dvh bg-background">
      <div className="relative z-10">
        <StorefrontHeader query={query} onQueryChange={setQuery} />

        <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6">
          <h1 className="font-ui text-headline-sm font-bold text-on-surface">My Profile</h1>
          <p className="mt-1 font-ui text-body-sm text-on-surface-variant">
            Your name, photo and email — used across your bookings.
          </p>

          <div className="mt-6">
            {signedIn === null ? (
              <p className="py-16 text-center font-ui text-body-sm text-on-surface-variant">Loading…</p>
            ) : !signedIn ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-glass-stroke bg-surface-container-lowest py-16 text-center">
                <LogIn className="h-6 w-6 text-on-surface-variant" />
                <p className="font-ui text-body-sm text-on-surface-variant">
                  Sign in with your mobile number to set up your profile.
                </p>
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="rounded-xl bg-primary-container px-5 py-2.5 font-ui text-label-lg font-semibold text-white transition-colors hover:bg-primary hover:text-on-primary"
                >
                  Sign In
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-glass-stroke bg-surface-container-lowest p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-5">
                  <div className="relative">
                    {profile?.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={profile.photoUrl}
                        alt={profile.name || "Profile photo"}
                        className="h-24 w-24 rounded-full object-cover ring-1 ring-glass-stroke"
                      />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-full bg-surface-container-high ring-1 ring-glass-stroke">
                        <User className="h-9 w-9 text-on-surface-variant" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      title="Change photo"
                      aria-label="Change photo"
                      className="absolute -bottom-0.5 -right-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-on-surface text-surface shadow-soft transition-transform active:scale-95 disabled:opacity-60"
                    >
                      {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept={ACCEPTED_IMAGE_TYPES.join(",")}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhoto(file);
                      }}
                    />
                  </div>

                  <div className="min-w-0">
                    <p className="font-ui text-body-md font-bold text-on-surface">{profile?.name || "Add your name"}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-ui text-body-sm text-primary">
                      <Phone className="h-3.5 w-3.5 shrink-0" /> +91 {profile?.mobile}
                    </p>
                    <p className="mt-2 font-ui text-label-sm text-on-surface-variant">JPG or PNG, up to 2MB.</p>
                    {profile?.photoUrl && (
                      <button
                        type="button"
                        onClick={removePhoto}
                        disabled={uploading}
                        className="mt-1 text-[11px] font-medium text-danger hover:underline disabled:opacity-50"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSave} className="mt-6 space-y-4 border-t border-glass-stroke pt-6">
                  <div>
                    <label className="mb-1.5 block font-ui text-body-sm text-on-surface-variant" htmlFor="profile-name">
                      Full name
                    </label>
                    <input
                      id="profile-name"
                      value={name}
                      onChange={(e) => {
                        setSaved(false);
                        setName(e.target.value);
                      }}
                      placeholder="e.g. Durgaji Yedida"
                      maxLength={80}
                      className="w-full rounded-xl border border-glass-stroke bg-surface-container px-4 py-3 font-ui text-body-md text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-ui text-body-sm text-on-surface-variant" htmlFor="profile-email">
                      Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setSaved(false);
                        setEmail(e.target.value);
                      }}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-glass-stroke bg-surface-container px-4 py-3 font-ui text-body-md text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-70"
                    />
                    <p className="mt-1.5 font-ui text-label-sm text-on-surface-variant">
                      Used to prefill event registration forms. Your mobile number stays your sign-in.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-ui text-body-sm text-on-surface-variant">Mobile number</label>
                    <input value={`+91 ${profile?.mobile ?? ""}`} disabled readOnly className="w-full rounded-xl border border-glass-stroke bg-surface-container px-4 py-3 font-ui text-body-md text-on-surface placeholder:text-on-surface-variant/50 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-70" />
                    <p className="mt-1.5 font-ui text-label-sm text-on-surface-variant">
                      This is the number you verified when signing in, so it can&apos;t be edited here.
                    </p>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded-lg bg-danger/10 px-3.5 py-3 text-sm text-danger">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      {error}
                    </div>
                  )}

                  <div className="flex justify-end">
                    {/* Plain elements rather than the shared ui/Button and
                        ui/Input here. Those two are styled in the admin's
                        ink/mist palette and `cn` is plain clsx with no
                        tailwind-merge, so a className override would land in
                        the attribute beside the base classes and let CSS
                        source order decide the winner — which is a coin
                        toss. Restyling them centrally would hit the 25
                        admin screens that depend on the current look. */}
                    <button
                      type="submit"
                      disabled={saving}
                      className={cn(
                        "flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-6 font-ui text-label-lg font-semibold transition-colors disabled:opacity-60",
                        saved
                          ? "border border-glass-stroke bg-surface-container text-on-surface"
                          : "bg-primary-container text-white hover:bg-primary hover:text-on-primary"
                      )}
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : saved ? (
                        <>
                          <Check className="h-4 w-4" /> Saved
                        </>
                      ) : (
                        "Save Changes"
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>

        <Footer />
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSignedIn={() => {
          setLoginOpen(false);
          load();
        }}
      />
    </div>
  );
}
