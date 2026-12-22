"use client";

import { useEffect, useState } from "react";
import { UnlisteddLetters } from "@/components/brand/UnlisteddLogo";
import { MazeMark } from "@/components/brand/MazeMark";
import { useScene, walkMaze } from "@/components/motion/scene";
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

  const ref = useScene<HTMLElement>("arrive", walkMaze);
  const activeIcons = ICONS.filter((i) => links?.[i.key]);
  const year = new Date().getFullYear();

  return (
    <footer ref={ref} className="footer relative z-10 mt-10 overflow-clip border-t border-glass-stroke bg-surface-container-lowest">
      <div className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-28">
        <div className="flex items-end justify-between gap-8">
          <div>
            <p className="eyebrow text-primary">Unlistedd · Hyderabad</p>
            <p className="statement mt-5 text-[3.25rem] text-on-surface sm:text-[6rem]">
              now <span className="text-primary">you</span> know.
            </p>
          </div>
          {/* Finishes its walk as the page ends. */}
          <MazeMark mode="progress" className="footer__maze h-24 w-auto shrink-0 text-primary sm:h-40" />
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

        <p className="mt-10 font-ui text-[11px] text-on-surface-variant/70">© {year} UNLISTEDD. All rights reserved.</p>
      </div>
      <div data-reveal="letters" className="mx-auto mt-10 max-w-[1800px] px-4 pb-6 text-primary sm:mt-16 sm:px-6">
        <UnlisteddLetters title="UNLISTEDD" className="block h-auto w-full" />
      </div>
    </footer>
  );
}
