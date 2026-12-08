/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // GO-27: lint runs on build and blocks a deploy on any ESLint error. Config
  // is .eslintrc.json (next/core-web-vitals). The one cosmetic rule that had
  // 51 pre-existing hits — react/no-unescaped-entities (apostrophes in JSX,
  // which render fine) — is turned off there; every other rule is enforced.
  eslint: { ignoreDuringBuilds: false },
  experimental: {
    // Without this, Next.js's webpack bundler tries to bundle firebase-admin
    // (and its transitive deps jwks-rsa/jose) itself, which breaks with
    // "ERR_REQUIRE_ESM" since jose ships an ESM-only build that jwks-rsa
    // requires the CommonJS way. Marking it external skips bundling — Node
    // just requires it normally from node_modules at runtime, where its own
    // package.json-driven ESM/CJS resolution works correctly.
    serverComponentsExternalPackages: ["@prisma/client", "bcryptjs", "firebase-admin"],

    // Next's client-side Router Cache reuses an already-fetched RSC payload
    // for `dynamic` seconds on dynamic routes, so navigating back to a page you
    // just visited restores instantly instead of re-hitting the server.
    //
    // This was previously 0 (refetch every navigation) out of caution about
    // stale storefront prices. Measured cost of that: every back/forward and
    // every sidebar click in the admin waited on a full server round trip
    // (~150–700ms). Restored to 30 — the display value can be up to 30s stale
    // on a revisit, but that is cosmetic: the price a customer actually pays is
    // re-fetched live and recomputed server-side at checkout
    // (app/api/public/campaigns/[code]/checkout), never read from this cache.
    // 30s back/forward caching makes the whole app feel instant on revisit.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    // GO-11: a `hostname: "**"` wildcard turns /_next/image into an open
    // image proxy — any third party can serve their bandwidth off this
    // domain, and the optimizer will fetch arbitrary internal-facing HTTPS
    // endpoints that resolve from the deployment. Restrict to the hosts we
    // actually load images from: Vercel Blob (all campaign/ad/logo media is
    // uploaded there). Add a specific partner CDN host here if one is ever
    // introduced — never restore the "**" wildcard.
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      // Added deliberately (not a wildcard) for events whose image is a
      // direct Unsplash link rather than an uploaded Vercel Blob file —
      // a specific, intentional host, same as this comment block already
      // asked for, not a return to "**".
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
  // GO-10: baseline security headers (there were none). A full
  // Content-Security-Policy is deliberately not set here — it needs runtime
  // testing against the Razorpay checkout embed and the getUserMedia QR
  // scanner before it can be locked down safely — but the headers below are
  // safe to apply globally and close the concrete gaps (clickjacking of the
  // admin portal, MIME sniffing, referrer leakage, transport downgrade).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // frame-ancestors is the modern equivalent and also covers browsers
          // that ignore X-Frame-Options; scoped to just this directive so it
          // does not restrict scripts/styles/embeds the app relies on.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          // Camera stays enabled for self — the /staff QR scanner uses
          // getUserMedia; microphone and geolocation are not used anywhere.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // The admin "Events" section moved from /admin/campaigns to /admin/events.
  // Keep old bookmarks / in-flight links working. (The data API stays at
  // /api/campaigns — only the admin page route was renamed.)
  async redirects() {
    return [
      { source: "/admin/campaigns", destination: "/admin/events", permanent: true },
      { source: "/admin/campaigns/:path*", destination: "/admin/events/:path*", permanent: true },
    ];
  },
};

module.exports = nextConfig;
