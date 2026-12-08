"use client";

// Root error boundary — catches anything an unhandled exception in a
// Server Component render would otherwise throw as a raw stack trace (in
// production; in dev Next.js's own overlay still takes priority). Most
// commonly this fires when the code references a schema field whose
// migration hasn't been applied to the database yet.
export default function RootError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#F6F0E9] px-4 text-center">
      <p className="max-w-md text-sm text-ink-500">
        Something went wrong loading this page. If you just changed the database schema, make sure the migration
        has been applied and the Prisma client regenerated.
      </p>
      <button
        onClick={reset}
        className="rounded-xl border border-mist-300 bg-white px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-50"
      >
        Try again
      </button>
    </div>
  );
}
