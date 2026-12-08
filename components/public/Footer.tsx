"use client";

import { useEffect, useState } from "react";
import { UnlisteddLockup } from "@/components/brand/UnlisteddLogo";
import Link from "next/link";
import { Facebook, Twitter, Instagram, Youtube, Linkedin, Globe } from "lucide-react";

type SocialLinks = {
  facebookUrl: string | null;
  twitterUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
};

const ICONS: { key: keyof SocialLinks; label: string; Icon: typeof Facebook }[] = [
  { key: "facebookUrl", label: "Facebook", Icon: Facebook },
  { key: "twitterUrl", label: "X (Twitter)", Icon: Twitter },
  { key: "instagramUrl", label: "Instagram", Icon: Instagram },
  { key: "youtubeUrl", label: "YouTube", Icon: Youtube },
  { key: "linkedinUrl", label: "LinkedIn", Icon: Linkedin },
  { key: "websiteUrl", label: "Website", Icon: Globe },
];

/** Site-wide footer for the public storefront pages — logo between two
 *  divider lines, admin-configured social icons (Settings > Social Links),
 *  and a copyright line. Social icons for any unset link are simply left
 *  out rather than shown disabled/greyed. */
// Social links are global and change rarely, but the Footer renders on every
// storefront page — so without this it re-fetched /api/public/settings/social
// on each navigation. Cache the result for the tab's lifetime (seeded by the
// homepage's server-fetched value) so it's fetched at most once per session.
let socialCache: SocialLinks | null = null;

export function Footer({ initialLinks }: { initialLinks?: SocialLinks | null }) {
  const [links, setLinks] = useState<SocialLinks | null>(initialLinks ?? socialCache);

  useEffect(() => {
    // Server already provided the links (homepage) — seed the cache, no fetch.
    if (initialLinks !== undefined) {
      if (initialLinks) socialCache = initialLinks;
      return;
    }
    // Already fetched earlier this session — reuse it, no round trip.
    if (socialCache) {
      setLinks(socialCache);
      return;
    }
    fetch("/api/public/settings/social")
      .then((res) => res.json())
      .then((d) => {
        socialCache = d;
        setLinks(d);
      })
      .catch(() => setLinks(null));
  }, [initialLinks]);

  const activeIcons = ICONS.filter((i) => links?.[i.key]);
  const year = new Date().getFullYear();

  return (
    <footer className="relative z-10 border-t border-glass-stroke bg-surface-container-lowest text-center">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-section-gap sm:py-14">
        {/* Full primary identity unit — symbol, wordmark and tagline — at
            140px, above the brand book's 100px digital minimum (p.08). */}
        <UnlisteddLockup title="UNLISTEDD — Few Know. Fewer Enter." className="mx-auto h-auto w-[140px] text-primary" />
        <p className="mt-4 font-body-md text-body-md text-on-surface-variant">Hyderabad</p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 font-label-md text-label-sm text-on-surface-variant">
          <Link href="/about" className="hover:text-primary">About</Link>
          <span className="text-on-surface-variant/40">·</span>
          <Link href="/contact" className="hover:text-primary">Contact</Link>
          <span className="text-on-surface-variant/40">·</span>
          <Link href="/privacy" className="hover:text-primary">Privacy</Link>
          <span className="text-on-surface-variant/40">·</span>
          <Link href="/refund-policy" className="hover:text-primary">Refund Policy</Link>
          <span className="text-on-surface-variant/40">·</span>
          <Link href="/cancellation-policy" className="hover:text-primary">Cancellation Policy</Link>
          <span className="text-on-surface-variant/40">·</span>
          <Link href="/terms" className="hover:text-primary">Terms &amp; Conditions</Link>
        </div>

        {activeIcons.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {activeIcons.map(({ key, label, Icon }) => (
              <a
                key={key}
                href={links![key]!}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-container/10 text-primary/70 transition-colors hover:bg-primary-container/20 hover:text-primary"
              >
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        )}

        <p className="mt-8 text-xs text-on-surface-variant/60">© {year} UNLISTEDD. All rights reserved.</p>
      </div>
    </footer>
  );
}
