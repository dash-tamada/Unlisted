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
    <footer className="relative z-10 mt-10 border-t border-glass-stroke bg-surface-container-lowest">
      <div className="mx-auto max-w-5xl px-4 pb-10 pt-14 sm:px-6 sm:pt-20">
        <div className="grid gap-12 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <p className="eyebrow text-primary">Unlistedd · Hyderabad</p>
            <p className="statement mt-5 text-[3rem] text-on-surface sm:text-[5rem]">
              few know.
              <br />
              <span className="text-primary">fewer enter.</span>
            </p>
          </div>
          {/* Full primary identity unit — symbol, wordmark and tagline — at
              140px, above the brand book's 100px digital minimum (p.08). */}
          <UnlisteddLockup title="UNLISTEDD — Few Know. Fewer Enter." className="h-auto w-[140px] text-primary" />
        </div>

        <div className="hairline mt-12" />

        <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <nav className="flex flex-wrap gap-x-6 gap-y-3">
            {[
              ["/about", "About"],
              ["/contact", "Contact"],
              ["/privacy", "Privacy"],
              ["/refund-policy", "Refunds"],
              ["/cancellation-policy", "Cancellations"],
              ["/terms", "Terms"],
            ].map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className="eyebrow !text-[10px] !tracking-[0.3em] text-on-surface-variant transition-colors duration-quick hover:text-primary"
              >
                {label}
              </Link>
            ))}
          </nav>

          {activeIcons.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeIcons.map(({ key, label, Icon }) => (
                <a
                  key={key}
                  href={links![key]!}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-sm border border-glass-stroke text-on-surface-variant transition-colors duration-quick hover:border-primary hover:text-primary"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          )}
        </div>

        <p className="mt-10 font-ui text-[11px] text-on-surface-variant/60">© {year} UNLISTEDD. All rights reserved.</p>
      </div>
    </footer>
  );
}
