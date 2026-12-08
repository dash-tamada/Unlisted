import { redirect } from "next/navigation";

// This route moved to the site root (getout.live/tamadamedia instead of
// getout.live/organiser/tamadamedia) — see app/[organiserSlug]/page.tsx for
// the real page. Kept as a redirect, not deleted, so a link already shared
// with the old /organiser/... path still lands somewhere instead of 404ing.
export default function LegacyOrganiserRedirect({ params }: { params: { name: string } }) {
  redirect(`/${params.name.toLowerCase()}`);
}
