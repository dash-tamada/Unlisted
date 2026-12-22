import Link from "next/link";
import Image from "next/image";
import { VIBE_LABELS, VIBE_IMAGES, VIBE_ACCENTS } from "@/lib/vibes";
import { SectionHeading } from "./SectionHeading";

/**
 * Four doors, one per vibe, each leading to its /vibe/[category] page.
 *
 * One wall of four on larger screens, a grid on phones. A category with no
 * photograph yet falls back to its accent colour rather than an empty frame.
 */
export function BrowseByVibe() {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-28">
      <SectionHeading eyebrow="Find your crowd" title="pick a door" href="/events" linkLabel="See all" />
      <div className="vibes">
        {VIBE_LABELS.map((label) => {
          const image = VIBE_IMAGES[label];
          return (
            <Link key={label} href={`/vibe/${encodeURIComponent(label)}`} className="vibe" data-reveal="slit">
              <span
                className="slit absolute inset-0 overflow-hidden rounded-card"
                style={
                  image ? undefined : { background: `linear-gradient(160deg, rgb(${VIBE_ACCENTS[label]} / .4), #2a0c16)` }
                }
              >
                {image && (
                  <Image src={image} alt="" fill sizes="(min-width: 768px) 50vw, 50vw" className="vibe__img object-cover" />
                )}
                <span className="absolute inset-0 bg-gradient-to-t from-[#1a060e] via-[#1a060e]/30 to-transparent" />
                <span className="vibe__label font-display">{label}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}