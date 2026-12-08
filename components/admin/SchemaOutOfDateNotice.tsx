"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";

/**
 * Shown when an admin panel's data load fails.
 *
 * The recovery instructions live in ONE place rather than being repeated in
 * every panel, because they've already changed twice and three copies drifting
 * apart is how a user ends up following stale advice.
 *
 * The dev-server caveat is the important part and is easy to miss: on Windows
 * `prisma generate` fails with EPERM if `next dev` is running, because the
 * running server holds query_engine-windows.dll.node open. The rewrite fails,
 * the command looks like it did something, and the app carries on with the old
 * client — which is exactly the loop this notice exists to break.
 */
export function SchemaOutOfDateNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-danger/10 px-4 py-3.5">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
      <div>
        <p className="text-sm font-medium text-ink-900">{message}</p>
        <p className="mt-2 text-xs text-ink-600">
          Stop the dev server first (<kbd className="rounded border border-mist-300 bg-white px-1 py-0.5 font-mono text-[10px]">Ctrl</kbd>+
          <kbd className="rounded border border-mist-300 bg-white px-1 py-0.5 font-mono text-[10px]">C</kbd>), then run{" "}
          <code className="rounded bg-mist-100 px-1.5 py-0.5 font-mono text-[11px]">npm run db:sync</code> and start it again with{" "}
          <code className="rounded bg-mist-100 px-1.5 py-0.5 font-mono text-[11px]">npm run dev</code>.
        </p>
        <p className="mt-1.5 text-[11px] text-ink-500">
          On Windows the regenerate step fails silently if the dev server is still running — it holds the Prisma engine file open.
        </p>
        <Button size="sm" variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}
