import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Storefront redesign (Aug 2026) â€” Stitch-generated design tokens,
        // added verbatim under their own flat hyphenated keys so the
        // provided markup's classes (bg-primary-container, text-on-surface-
        // variant, border-glass-stroke, etc.) work unmodified. Purely
        // additive: none of these names collide with the ink/mist/brand/gold
        // palette above, which app/admin and app/staff keep using untouched.
        // Originally a dark glass palette; replaced Aug 2026 with this warm
        // light/cream palette per a newer Stitch export â€” same key names,
        // new hex values, so no component classNames needed to change.
        // Storefront Material tokens. The literal hexes these used to hold
        // now live in app/globals.css as RGB-channel CSS variables, so the
        // same class names resolve to the light OR dark value depending on
        // whether an ancestor carries data-theme="dark" â€” see that file for
        // why the theme is scoped rather than swapped globally.
        //
        // The `rgb(... / <alpha-value>)` form is what keeps Tailwind opacity
        // modifiers working: bg-surface/80 and text-on-surface/60 both still
        // compile. A bare `var(--c-surface)` would silently break them.
        "primary": "rgb(var(--c-primary) / <alpha-value>)",
        "surface-tint": "rgb(var(--c-surface-tint) / <alpha-value>)",
        "on-primary": "rgb(var(--c-on-primary) / <alpha-value>)",
        "primary-container": "rgb(var(--c-primary-container) / <alpha-value>)",
        "on-primary-container": "rgb(var(--c-on-primary-container) / <alpha-value>)",
        "secondary": "rgb(var(--c-secondary) / <alpha-value>)",
        "on-secondary": "rgb(var(--c-on-secondary) / <alpha-value>)",
        "secondary-container": "rgb(var(--c-secondary-container) / <alpha-value>)",
        "on-secondary-container": "rgb(var(--c-on-secondary-container) / <alpha-value>)",
        "tertiary": "rgb(var(--c-tertiary) / <alpha-value>)",
        "on-tertiary": "rgb(var(--c-on-tertiary) / <alpha-value>)",
        "tertiary-container": "rgb(var(--c-tertiary-container) / <alpha-value>)",
        "on-tertiary-container": "rgb(var(--c-on-tertiary-container) / <alpha-value>)",
        "error": "rgb(var(--c-error) / <alpha-value>)",
        "on-error": "rgb(var(--c-on-error) / <alpha-value>)",
        "error-container": "rgb(var(--c-error-container) / <alpha-value>)",
        "on-error-container": "rgb(var(--c-on-error-container) / <alpha-value>)",
        "background": "rgb(var(--c-background) / <alpha-value>)",
        "on-background": "rgb(var(--c-on-background) / <alpha-value>)",
        "surface": "rgb(var(--c-surface) / <alpha-value>)",
        "on-surface": "rgb(var(--c-on-surface) / <alpha-value>)",
        "surface-variant": "rgb(var(--c-surface-variant) / <alpha-value>)",
        "on-surface-variant": "rgb(var(--c-on-surface-variant) / <alpha-value>)",
        "outline": "rgb(var(--c-outline) / <alpha-value>)",
        "outline-variant": "rgb(var(--c-outline-variant) / <alpha-value>)",
        "inverse-surface": "rgb(var(--c-inverse-surface) / <alpha-value>)",
        "inverse-on-surface": "rgb(var(--c-inverse-on-surface) / <alpha-value>)",
        "inverse-primary": "rgb(var(--c-inverse-primary) / <alpha-value>)",
        "surface-dim": "rgb(var(--c-surface-dim) / <alpha-value>)",
        "surface-bright": "rgb(var(--c-surface-bright) / <alpha-value>)",
        "surface-container-lowest": "rgb(var(--c-surface-container-lowest) / <alpha-value>)",
        "surface-container-low": "rgb(var(--c-surface-container-low) / <alpha-value>)",
        "surface-container": "rgb(var(--c-surface-container) / <alpha-value>)",
        "surface-container-high": "rgb(var(--c-surface-container-high) / <alpha-value>)",
        "surface-container-highest": "rgb(var(--c-surface-container-highest) / <alpha-value>)",
        "primary-fixed": "rgb(var(--c-primary-fixed) / <alpha-value>)",
        "primary-fixed-dim": "rgb(var(--c-primary-fixed-dim) / <alpha-value>)",
        "on-primary-fixed": "rgb(var(--c-on-primary-fixed) / <alpha-value>)",
        "on-primary-fixed-variant": "rgb(var(--c-on-primary-fixed-variant) / <alpha-value>)",
        "secondary-fixed": "rgb(var(--c-secondary-fixed) / <alpha-value>)",
        "secondary-fixed-dim": "rgb(var(--c-secondary-fixed-dim) / <alpha-value>)",
        "on-secondary-fixed": "rgb(var(--c-on-secondary-fixed) / <alpha-value>)",
        "on-secondary-fixed-variant": "rgb(var(--c-on-secondary-fixed-variant) / <alpha-value>)",
        "tertiary-fixed": "rgb(var(--c-tertiary-fixed) / <alpha-value>)",
        "tertiary-fixed-dim": "rgb(var(--c-tertiary-fixed-dim) / <alpha-value>)",
        "on-tertiary-fixed": "rgb(var(--c-on-tertiary-fixed) / <alpha-value>)",
        "on-tertiary-fixed-variant": "rgb(var(--c-on-tertiary-fixed-variant) / <alpha-value>)",
        // Already rgba() with baked-in alpha, so no <alpha-value> slot â€”
        // these are a tuned frosted edge/fill, not a solid colour to tint.
        "glass-stroke": "var(--c-glass-stroke)",
        "glass-fill": "var(--c-glass-fill)",
        // â”€â”€ UNLISTEDD admin/staff palette (brand book p.10) â”€â”€
        // ink: burgundy-black text & dark chrome; mist: warm-ivory grounds;
        // brand: burgundy scale centred on #521B2D (brand-500);
        // gold: antique gold #B79663; blush: soft rose #D8C2C5 (named blush
        // so Tailwind's own rose-* scale, used for error states, is untouched).
        ink: {
          950: "#14060C",
          900: "#1E0A12",
          800: "#2E1520",
          700: "#432634",
          600: "#5C3F4A",
          500: "#7A6067",
        },
        mist: {
          50: "#FBF8F4",
          100: "#F6F0E9",
          200: "#ECE2D8",
          300: "#DCCDC2",
        },
        brand: {
          50: "#FAF3F4",
          100: "#F3E4E7",
          200: "#E6CBD0",
          300: "#C99CA7",
          400: "#94485F",
          500: "#521B2D",
          600: "#4A1828",
          700: "#3D1321",
          800: "#2E0E19",
          900: "#200A11",
        },
        gold: {
          400: "#CDB287",
          500: "#B79663",
          600: "#96784A",
        },
        blush: {
          100: "#F0E4E5",
          300: "#D8C2C5",
          500: "#B08990",
        },
        burgundy: "#521B2D",
        ivory: "#F6F0E9",
        success: "#1F9D65",
        danger: "#E24A4A",
      },
      fontFamily: {
        // UNLISTEDD type (brand book p.11â€“13): Pressio, a bold condensed
        // face, for titles and short statements; Montserrat for everything
        // that has to be read. Pressio is not on Google Fonts, so Saira
        // Condensed stands in via --font-pressio until licensed Pressio
        // files are dropped into app/fonts (see app/layout.tsx).
        // "Pressio" first: licensed files, once added (see globals.css), win
        // automatically; Saira Condensed (--font-pressio) stands in until then.
        display: ["Pressio", "var(--font-pressio)", "var(--font-montserrat)", "sans-serif"],
        sans: ["var(--font-montserrat)", "sans-serif"],
        // Brand-named aliases, for new code.
        brand: ["Pressio", "var(--font-pressio)", "sans-serif"],
        // Brand book statement type: Outfit Thin/Light, set large and
        // lowercase ("logo", "primary font", "brand colors").
        statement: ["var(--font-outfit)", "var(--font-montserrat)", "sans-serif"],
        // Storefront-only redesign faces (see app/layout.tsx) â€” Poppins
        // stands in for the style guide's Google Sans (section/event
        // headings), Plus Jakarta Sans for its Neue Montreal (body/UI
        // text where the default font-sans/Inter isn't a close enough
        // match). Not used anywhere under app/admin, so the admin panel's
        // existing font-display (Manrope) and font-sans (Inter) body text
        // are untouched.
        editorial: ["Pressio", "var(--font-pressio)", "sans-serif"],
        ui: ["var(--font-montserrat)", "sans-serif"],
        // Storefront redesign type scale â€” all one face (the Stitch source
        // specifies "Plus Jakarta Sans" for every token), reusing the SAME
        // next/font-loaded file as "ui" above (var(--font-jakarta)) rather
        // than pulling in a second copy over a Google Fonts <link>. Named to
        // match the Stitch markup's font-label-md/font-headline-lg/etc.
        // classes so that markup ports over unmodified. label-md/label-sm
        // predate this palette swap and have no Stitch equivalent in the
        // newest export â€” kept as-is since real components still use them.
        "label-md": ["var(--font-montserrat)", "sans-serif"],
        "body-lg": ["var(--font-montserrat)", "sans-serif"],
        "headline-lg": ["var(--font-montserrat)", "sans-serif"],
        "display-lg-mobile": ["var(--font-montserrat)", "sans-serif"],
        "label-sm": ["var(--font-montserrat)", "sans-serif"],
        "headline-md": ["var(--font-montserrat)", "sans-serif"],
        "display-lg": ["var(--font-montserrat)", "sans-serif"],
        "body-md": ["var(--font-montserrat)", "sans-serif"],
        "body-sm": ["var(--font-montserrat)", "sans-serif"],
        "label-lg": ["var(--font-montserrat)", "sans-serif"],
        "headline-sm": ["var(--font-montserrat)", "sans-serif"],
        "headline-lg-mobile": ["var(--font-montserrat)", "sans-serif"],
      },
      fontSize: {
        "label-md": ["14px", { lineHeight: "20px", letterSpacing: "0.01em", fontWeight: "600" }],
        "body-lg": ["18px", { lineHeight: "28px", fontWeight: "400" }],
        "headline-lg": ["32px", { lineHeight: "40px", letterSpacing: "-0.01em", fontWeight: "700" }],
        "display-lg-mobile": ["32px", { lineHeight: "40px", letterSpacing: "-0.02em", fontWeight: "800" }],
        "label-sm": ["12px", { lineHeight: "16px", letterSpacing: "0.04em", fontWeight: "600" }],
        "headline-md": ["24px", { lineHeight: "32px", fontWeight: "700" }],
        "display-lg": ["48px", { lineHeight: "56px", letterSpacing: "-0.02em", fontWeight: "800" }],
        "body-md": ["16px", { lineHeight: "24px", fontWeight: "400" }],
        "body-sm": ["14px", { lineHeight: "20px", fontWeight: "400" }],
        "label-lg": ["14px", { lineHeight: "20px", letterSpacing: "0.02em", fontWeight: "600" }],
        "headline-sm": ["20px", { lineHeight: "28px", fontWeight: "700" }],
        "headline-lg-mobile": ["24px", { lineHeight: "32px", fontWeight: "700" }],
      },
      spacing: {
        base: "8px",
        "section-gap": "80px",
        "stack-sm": "12px",
        "margin-mobile": "24px",
        gutter: "24px",
        "stack-md": "24px",
        xs: "4px",
        xl: "32px",
        lg: "24px",
        xxl: "48px",
        "container-margin-mobile": "20px",
        xxxl: "64px",
        md: "16px",
        unit: "4px",
        "container-margin-desktop": "80px",
        sm: "8px",
      },
      borderRadius: {
        "xl2": "0.625rem",
        "xl3": "0.875rem",
        // Poster-scale radii for the storefront's cards, hero and sheets.
        // Brand book frames are sharp hairline rectangles, so storefront
        // cards and hero art sit on near-square corners.
        "card": "0.25rem",
        "sheet": "1.25rem",
        "hero": "0.375rem",
      },
      // One motion vocabulary. Previously each component picked its own
      // cubic-bezier and duration inline, so nothing felt like it belonged to
      // the same product. `expo` is the decelerating curve used for anything
      // entering the screen; `spring` overshoots slightly, for press states.
      transitionTimingFunction: {
        expo: "cubic-bezier(0.16, 1, 0.3, 1)",
        spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
        // Carousel travel: symmetric ease-in-out, close to a sine curve.
        // Both ends taper at the same rate, so the slide leaves and arrives
        // equally gently â€” an asymmetric curve makes one end feel abrupt,
        // which is what reads as "not smooth" on something moving a full
        // viewport width.
        slide: "cubic-bezier(0.4, 0, 0.6, 1)",
      },
      transitionDuration: {
        instant: "120ms",
        quick: "220ms",
        smooth: "360ms",
        slow: "600ms",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(15,20,32,0.04), 0 1px 3px rgba(15,20,32,0.04)",
        card: "0 1px 2px rgba(15,20,32,0.05), 0 1px 1px rgba(15,20,32,0.03)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(12px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.92)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        // Staggered scroll reveal â€” paired with an IntersectionObserver so
        // it fires when a rail actually enters view, not on mount.
        "reveal-up": {
          "0%": { opacity: "0", transform: "translateY(24px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        // Slow drift behind the hero, so a static poster still feels alive.
        "hero-pan": {
          "0%": { transform: "scale(1.08) translate3d(0, 0, 0)" },
          "100%": { transform: "scale(1.16) translate3d(-2%, -1.5%, 0)" },
        },
        // The "liquid" motion behind the hero. Deliberately transform-only:
        // the organic warping comes from a STATIC SVG turbulence filter that
        // the browser rasterises once, while these keyframes just slide and
        // rotate the result on the GPU. Animating the filter itself would
        // recompute displacement every frame on a full-bleed image, which is
        // exactly how a background effect ends up costing more than the rest
        // of the page combined.
        "liquid-a": {
          "0%": { transform: "scale(1.35) translate3d(0, 0, 0) rotate(0deg)" },
          "50%": { transform: "scale(1.5) translate3d(3%, -2%, 0) rotate(4deg)" },
          "100%": { transform: "scale(1.35) translate3d(-2%, 2%, 0) rotate(-3deg)" },
        },
        "liquid-b": {
          "0%": { transform: "scale(1.6) translate3d(0, 0, 0) rotate(0deg)" },
          "50%": { transform: "scale(1.4) translate3d(-4%, 3%, 0) rotate(-5deg)" },
          "100%": { transform: "scale(1.6) translate3d(3%, -3%, 0) rotate(4deg)" },
        },
        "sheet-up": {
          "0%": { transform: "translateY(100%)" },
          "100%": { transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        float: {
          "0%": { transform: "translate(0, 0) scale(1)", opacity: "0.4" },
          "33%": { transform: "translate(60px, -40px) scale(1.15)", opacity: "0.6" },
          "66%": { transform: "translate(-40px, 60px) scale(0.9)", opacity: "0.5" },
          "100%": { transform: "translate(0, 0) scale(1)", opacity: "0.4" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both",
        "scale-in": "scale-in 0.4s cubic-bezier(0.16,1,0.3,1) both",
        shimmer: "shimmer 2.5s linear infinite",
        float: "float 20s ease-in-out infinite alternate",
        "reveal-up": "reveal-up 0.55s cubic-bezier(0.16,1,0.3,1) both",
        "hero-pan": "hero-pan 18s ease-in-out infinite alternate",
        // Different durations and no shared factor, so the two layers drift
        // in and out of phase instead of visibly looping together.
        "liquid-a": "liquid-a 26s ease-in-out infinite alternate",
        "liquid-b": "liquid-b 37s ease-in-out infinite alternate",
        "sheet-up": "sheet-up 0.36s cubic-bezier(0.16,1,0.3,1) both",
        "fade-in": "fade-in 0.4s cubic-bezier(0.16,1,0.3,1) both",
      },
    },
  },
  plugins: [],
};

export default config;
