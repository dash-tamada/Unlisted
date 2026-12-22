import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { Footer } from "@/components/public/Footer";

/** Simple content-only public page shell — About, Contact, Privacy — all
 *  sharing the standard header/footer chrome. `content` comes straight from
 *  Admin Settings > Site Pages (plain text, line breaks preserved); when an
 *  admin hasn't filled it in yet, `fallback` shows instead of a blank page. */
export function StaticPage({ title, content, fallback }: { title: string; content: string | null; fallback: string }) {
  return (
    <div className="storefront-ground min-h-dvh overflow-x-clip text-on-surface">
      <StorefrontHeader />
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <p className="eyebrow flex items-center gap-3 text-primary">
          <span aria-hidden className="h-px w-6 bg-primary/70" />
          Unlistedd
        </p>
        <h1 className="page-title statement mt-4 pb-1 !leading-[1.1] text-[3rem] text-on-surface sm:text-[5rem]">
          <span>{title}</span>
        </h1>
        <div className="hairline mt-8" />
        <div className="page-rise mt-8 whitespace-pre-line font-ui text-sm leading-relaxed text-on-surface-variant sm:text-base">
          {content || fallback}
        </div>
      </div>
      <Footer />
    </div>
  );
}
