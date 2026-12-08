import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { Music4, Trophy, Users, Building2, type LucideIcon } from "lucide-react";
import { VIBE_LABELS, VIBE_IMAGES, VIBE_ACCENTS, VIBE_ICONS, type VibeLabel } from "@/lib/vibes";

/** Icon per category. The accent that goes with it lives in lib/vibes.ts
 *  beside the labels, since the cover page needs it too. */
const VIBE_ICON: Record<VibeLabel, LucideIcon> = {
  Jamming: Music4,
  Sports: Trophy,
  Family: Users,
  Space: Building2,
};

/** Purely a discovery/browse entry point — each tile sends visitors to the
 *  full-screen /vibe/[category] cover page (see app/vibe/[category]/page.tsx),
 *  which itself lists that vibe's events. Decorative if nothing's tagged
 *  that way yet; the cover page just shows its own "nothing found" state
 *  rather than erroring.
 *
 *  Two presentations, chosen by width. Phones get compact icon tiles: at
 *  ~150px a photograph is too small to read as a place or a thing, so it
 *  stops being information and becomes texture behind a word — an icon at
 *  that size actually says something. Desktop uses the photo tile where a
 *  category has a photograph, and the same accent-and-icon treatment where
 *  it does not, so a category without artwork looks deliberate rather than
 *  broken. Both render the same links to the same routes. */
export function BrowseByVibe() {
  return (
    <section className="w-full">
      <div className="mx-auto w-full max-w-5xl px-4 pb-2 pt-6 sm:px-6 sm:py-9">
        <div className="mb-4 flex items-baseline justify-between gap-3 sm:mb-6">
          <h2 className="font-editorial text-xl font-bold uppercase tracking-wide text-on-surface sm:text-3xl">
            Browse by vibe
          </h2>
          <Link
            href="/events"
            className="shrink-0 font-ui text-label-md font-semibold text-primary transition-opacity hover:opacity-70"
          >
            See all <span aria-hidden>→</span>
          </Link>
        </div>

        {/* ---- phones: all four across one row ----
             Each tile is the supplied 3D artwork with its label beneath.
             The picture already contains that card's background wash and
             glow, so the tile paints none of its own — a CSS gradient under
             a baked-in one produces two glows in slightly different colours,
             which looks like a mistake rather than depth.

             The crops are 115x74. Displayed at ~76px wide, that is very
             close to 1:1 on a 2x screen and slightly soft on a 3x one; if
             the original artwork turns up, replacing the four files in
             public/vibes/icons is the whole change. */}
        <div className="grid grid-cols-4 gap-2.5 md:hidden">
          {VIBE_LABELS.map((label) => (
            <Link
              key={label}
              href={`/vibe/${encodeURIComponent(label)}`}
              className="overflow-hidden rounded-2xl border border-glass-stroke bg-surface-container-lowest transition-transform active:scale-[0.96]"
            >
              <div className="relative w-full" style={{ aspectRatio: "115 / 74" }}>
                <Image src={VIBE_ICONS[label]} alt="" fill sizes="25vw" className="object-cover" />
              </div>
              <p className="truncate px-1 pb-2 pt-1.5 text-center font-ui text-[10px] font-bold leading-none text-on-surface">
                {label}
              </p>
            </Link>
          ))}
        </div>

        {/* ---- tablet and up ---- */}
        <div className="hidden md:grid md:grid-cols-4 md:gap-4">
          {VIBE_LABELS.map((label) => {
            const image = VIBE_IMAGES[label];
            const Icon = VIBE_ICON[label];
            const accent = VIBE_ACCENTS[label];
            return (
              <Link
                key={label}
                href={`/vibe/${encodeURIComponent(label)}`}
                className="group relative aspect-square w-full overflow-hidden rounded-2xl bg-surface-container shadow-[0px_10px_30px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0px_20px_50px_rgba(0,0,0,0.12)]"
                style={
                  image
                    ? undefined
                    : { background: `linear-gradient(160deg, rgb(${accent} / 0.22), rgb(${accent} / 0.04) 65%)` }
                }
              >
                {image ? (
                  <>
                    {/* Rendered at ~240px in a four-up grid; the sources are
                        900-1200px. `sizes` is what stops Next serving the
                        full-width variant for a quarter-width tile. */}
                    <Image
                      src={image}
                      alt={label}
                      fill
                      sizes="(min-width: 1024px) 240px, 25vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                  </>
                ) : (
                  <span
                    className="absolute left-1/2 top-[38%] flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl transition-transform duration-500 group-hover:scale-110"
                    style={{ backgroundColor: `rgb(${accent} / 0.18)` }}
                  >
                    <Icon className="h-7 w-7" style={{ color: `rgb(${accent})` }} strokeWidth={1.9} />
                  </span>
                )}

                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-primary">Browse</p>
                  <p
                    className={cn(
                      "mt-0.5 font-editorial text-lg font-bold uppercase leading-[1.1] tracking-wide",
                      image ? "text-white" : "text-on-surface"
                    )}
                  >
                    {label}
                  </p>
                  <p className="mt-1 flex max-h-0 items-center gap-1 text-[11px] font-semibold text-primary opacity-0 transition-all duration-300 group-hover:max-h-4 group-hover:opacity-100">
                    Explore <span aria-hidden>→</span>
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
