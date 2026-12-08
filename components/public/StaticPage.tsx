import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { Footer } from "@/components/public/Footer";

/** Simple content-only public page shell — About, Contact, Privacy — all
 *  sharing the standard header/footer chrome. `content` comes straight from
 *  Admin Settings > Site Pages (plain text, line breaks preserved); when an
 *  admin hasn't filled it in yet, `fallback` shows instead of a blank page. */
export function StaticPage({ title, content, fallback }: { title: string; content: string | null; fallback: string }) {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#F6F0E9]">
      <StorefrontHeader />
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-editorial text-3xl font-bold uppercase tracking-wide text-ink-900 sm:text-4xl">{title}</h1>
        <div className="mt-6 whitespace-pre-line text-sm leading-relaxed text-ink-700 sm:text-base">
          {content || fallback}
        </div>
      </div>
      <Footer />
    </div>
  );
}
