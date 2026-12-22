import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

/** Storefront section title in the brand book's voice: a wide-tracked gold
 *  eyebrow over a large, thin, lowercase Outfit statement ("logo",
 *  "primary font", "brand colors" in the book). The title rises into place
 *  the first time it is scrolled to (data-reveal, see MotionRoot). */
export function SectionHeading({
  eyebrow,
  title,
  href,
  linkLabel = "View all",
  className,
  children,
}: {
  eyebrow?: string;
  title: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  /** Extra controls on the right (e.g. rail arrows). */
  children?: React.ReactNode;
}) {
  return (
    <div data-reveal="heading" className={cn("mb-6 flex items-end justify-between gap-4 sm:mb-10", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="eyebrow flex items-center gap-3 text-primary">
            <span aria-hidden className="reveal-line h-px w-6 bg-primary/70" />
            {eyebrow}
          </p>
        )}
        {/* leading 1.15, not the statement default: truncate clips to the
            line box, which would otherwise shave the descenders off p/g/y.
            That same clipping is the mask the title rises out of. */}
        <h2 className="statement mt-2 truncate pb-1 !leading-[1.15] text-[2.5rem] text-on-surface sm:text-[4rem]">
          <span className="reveal-up inline-block">{title}</span>
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-3 pb-1.5">
        {href && (
          <Link
            href={href}
            className="eyebrow group flex items-center gap-2 !tracking-[0.25em] text-on-surface-variant transition-colors duration-quick hover:text-primary"
          >
            {linkLabel}
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-quick group-hover:translate-x-0.5" />
          </Link>
        )}
        {children}
      </div>
    </div>
  );
}