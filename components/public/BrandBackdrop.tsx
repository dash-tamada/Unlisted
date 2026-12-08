import { UnlisteddSymbol } from "@/components/brand/UnlisteddLogo";

// Oversized, barely-there maze symbols drifting down the page — the brand
// book's cover treatment (UNLISTEDD Brand Book p.00, a tone-on-tone maze
// behind the title). Positions are hand-picked so the marks alternate sides
// and never sit directly behind the centre column where event cards live.
const MARKS = [
  { top: "-4%", left: "-18%", height: "70vh", rotate: 0 },
  { top: "28%", left: "68%", height: "62vh", rotate: 90 },
  { top: "62%", left: "-12%", height: "58vh", rotate: 180 },
  { top: "88%", left: "72%", height: "50vh", rotate: 270 },
];

/** Decorative maze texture behind every public storefront page. Sits behind
 *  all content (z-0, pointer-events-none) and spans the full page height.
 *  Uses text-primary, so it is burgundy on the light theme and antique gold
 *  on the dark one — always at a whisper of opacity. */
export function BrandBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      {MARKS.map(({ top, left, height, rotate }, i) => (
        <UnlisteddSymbol
          key={i}
          style={{ position: "absolute", top, left, height, width: "auto", transform: `rotate(${rotate}deg)` }}
          className="text-primary opacity-[0.045]"
        />
      ))}
    </div>
  );
}
