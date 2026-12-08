import { MusicProvider } from "@/components/public/MusicProvider";

// No hardcoded background here on purpose — the quiz/wheel/registration/
// success screens each set their own bg-ink-950 on their root element
// (they need the dark, immersive look), while the event details page
// (app/campaign/[code]/event/page.tsx) wants the same light storefront
// theme as the homepage. Keeping this wrapper theme-neutral lets both
// coexist under the same route group.
export default function PublicCampaignLayout({ children }: { children: React.ReactNode }) {
  return (
    <MusicProvider>
      <div className="min-h-dvh w-full overflow-x-hidden">{children}</div>
    </MusicProvider>
  );
}
