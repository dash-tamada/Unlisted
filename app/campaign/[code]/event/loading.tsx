import { Loader2 } from "lucide-react";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";

// Shown instantly on a direct visit/refresh while the server fetches this
// event's data, instead of a blank/frozen-looking screen.
export default function EventDetailsPageLoading() {
  return (
    <div className="min-h-dvh bg-[#F6F0E9]">
      <StorefrontHeader />
      <div className="flex items-center justify-center py-32">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/40" />
      </div>
    </div>
  );
}
