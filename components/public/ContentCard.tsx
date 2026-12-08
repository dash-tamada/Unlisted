import { cn } from "@/lib/cn";

/**
 * The one card shape every module below the hero (About, Rewards, Rules,
 * FAQ, Final CTA) is built from — same radius, padding, border, background,
 * and hover state everywhere, so the bento grid reads as one design system
 * instead of a pile of differently-styled sections.
 */
export function ContentCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-full flex-col rounded-2xl border border-mist-200 bg-white p-5 shadow-soft transition-shadow duration-200 hover:shadow-[0_18px_36px_-18px_rgba(150,55,10,0.22)] sm:p-6",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-editorial text-base font-bold uppercase tracking-wide text-ink-900 sm:text-lg">{children}</h2>
  );
}
