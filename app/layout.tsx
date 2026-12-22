import type { Metadata, Viewport } from "next";
import { Montserrat, Outfit, Saira_Condensed } from "next/font/google";
import Script from "next/script";
import { MetaPixelPageView } from "@/components/public/MetaPixelPageView";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { RouteCurtain } from "@/components/motion/RouteCurtain";
import "./globals.css";
import "./motion.css";

// Google Analytics 4 (see analytics.google.com -> Admin -> Data streams ->
// your site for the property this reports into). Left unset in an
// environment on purpose — NEXT_PUBLIC_GA_MEASUREMENT_ID missing means no
// script is loaded at all, so local dev and preview deploys don't have to
// opt out, they just don't report unless the var is explicitly set there.
const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

// Meta Pixel — same "unset means skipped entirely" rule as GA above. The
// PageView-on-route-change behavior lives in components/public/
// MetaPixelPageView.tsx, since that needs a Client Component (usePathname).
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

// UNLISTEDD brand type (brand book p.11–13).
// Primary: Pressio — bold, condensed, for titles and short statements. It is
// a commercial face not on Google Fonts. The Tailwind stacks list "Pressio"
// first (see tailwind.config.ts and the @font-face note in globals.css), so
// licensed Pressio is used the moment its files are added; until then Saira
// Condensed (squared, condensed, closest free match) stands in under
// --font-pressio.
// Secondary: Montserrat — body, UI and supporting text.
// Statement: Outfit Thin/Light — the brand book's large lowercase headings
// ("logo", "primary font", "brand colors").
const pressio = Saira_Condensed({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-pressio",
  display: "swap",
});
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
const outfit = Outfit({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "UNLISTEDD | Few Know. Fewer Enter.",
    template: "%s | UNLISTEDD",
  },
  description:
    "UNLISTEDD — a discerning home for meaningful offline connections and experiences. Few know. Fewer enter.",
  applicationName: "UNLISTEDD",
  // Favicon is handled by the app/icon.png file convention below — Next.js
  // picks it up automatically and generates the correct <link> tags, so no
  // manual `icons` config is needed here.
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover", // lets full-bleed public campaign screens use safe-area insets on notched phones
  themeColor: "#521B2D",
};

// Runs before the first paint. Turns entrances on (and off again if the app's
// JavaScript never arrives, so nothing can stay hidden), and decides whether
// the opening plays: once per tab, homepage arrivals only. The storage key
// matches INTRO_SEEN_KEY in components/public/BrandSplash.tsx.
const MOTION_BOOT = `(function(){var d=document.documentElement,s=null;d.dataset.motion="on";setTimeout(function(){if(!window.__motion)delete d.dataset.motion},6000);try{s=sessionStorage.getItem("unlistedd:splash-seen")}catch(e){}if(location.pathname==="/"&&!s&&!matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.intro="play";d.dataset.enter="late"}})()`;

export default function RootLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  // The @modal parallel-route slot — renders the popup event-details view
  // (app/@modal/(...)campaign/[code]/event/page.tsx) on top of `children`
  // when reached via an in-app link, or nothing (app/@modal/default.tsx) on
  // every other route, including all of app/admin.
  modal: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className={`${pressio.variable} ${montserrat.variable} ${outfit.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
        {/* Material Symbols Outlined — only used by the storefront dark-theme
            redesign (Home/Discover/Event Details/Checkout, see
            .material-symbols-outlined in app/globals.css). Not an icon set
            admin/staff use (they stay on lucide-react), but a single shared
            stylesheet link here is simpler and no heavier than loading it
            per-page, since every storefront page needs it. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans">
        {children}
        {modal}
        <MotionRoot />
        <RouteCurtain />
        {GA_MEASUREMENT_ID && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`} strategy="afterInteractive" />
            <Script id="ga4-init" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${GA_MEASUREMENT_ID}');
              `}
            </Script>
          </>
        )}
        {META_PIXEL_ID && (
          <>
            <Script id="meta-pixel-init" strategy="afterInteractive">
              {`
                !function(f,b,e,v,n,t,s)
                {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                n.queue=[];t=b.createElement(e);t.async=!0;
                t.src=v;s=b.getElementsByTagName(e)[0];
                s.parentNode.insertBefore(t,s)}(window, document,'script',
                'https://connect.facebook.net/en_US/fbevents.js');
                fbq('init', '${META_PIXEL_ID}');
                fbq('track', 'PageView');
              `}
            </Script>
            {/* No-JS fallback, straight from Meta's own base code — not a
                next/image candidate, this is a 1x1 tracking beacon, not
                content. */}
            <noscript>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                height={1}
                width={1}
                style={{ display: "none" }}
                src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
                alt=""
              />
            </noscript>
            {/* Handles every PageView after the first — see that
                component's doc comment for why Meta's script needs this
                and GA4's doesn't. */}
            <MetaPixelPageView />
          </>
        )}
      </body>
    </html>
  );
}
