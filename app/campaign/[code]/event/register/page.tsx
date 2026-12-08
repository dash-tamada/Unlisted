"use client";

import { useParams } from "next/navigation";
import { RegisterFormContent } from "@/components/public/RegisterFormContent";

// Direct visits, refreshes, and shared links land here — the real,
// full-page registration route. When reached via a <Link> click from
// elsewhere in the app, Next.js instead intercepts the navigation and
// renders app/@modal/(...)campaign/[code]/event/register/page.tsx as a
// popup on top of whatever page you were on. Both share
// RegisterFormContent so they never drift apart.
export default function EventRegisterPage() {
  const params = useParams<{ code: string }>();
  return <RegisterFormContent code={params.code} variant="page" />;
}
