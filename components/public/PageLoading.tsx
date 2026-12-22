import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { MazeMark } from "@/components/brand/MazeMark";

/** Shown the moment a storefront page is asked for, while its data is
 *  fetched. Next prefetches this, so the doors between pages never have to
 *  stay shut waiting on the database. */
export function PageLoading({ label }: { label: string }) {
  return (
    <div className="min-h-dvh bg-background">
      <StorefrontHeader />
      <div className="flex items-center justify-center py-32" role="status" aria-label={label}>
        <MazeMark mode="loop" className="h-20 w-auto text-primary" />
      </div>
    </div>
  );
}
