"use client";

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";

export function Providers({ children, session }: { children: React.ReactNode; session: Session | null }) {
  // `session` is resolved on the server (admin shell layout) and passed in, so
  // SessionProvider uses it as initial state instead of fetching
  // /api/auth/session on mount — one fewer client round trip on every admin
  // page (and one fewer request competing for a serverless slot on first load).
  // refetchOnWindowFocus off stops it re-fetching later; the admin session is
  // long-lived and every mutation already goes through its own request.
  return (
    <SessionProvider session={session} refetchOnWindowFocus={false}>
      {children}
    </SessionProvider>
  );
}
