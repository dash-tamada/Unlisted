import { AlertTriangle } from "lucide-react";

export function Unavailable({ message }: { message?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FBF8F4] px-6 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#521B2D]/10 text-[#521B2D]">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="font-display text-lg font-semibold text-ink-900">Campaign Unavailable</h1>
      <p className="mt-2 max-w-sm text-sm text-ink-500">
        {message || "This campaign link is no longer active, or the QR code you scanned is invalid."}
      </p>
    </div>
  );
}
