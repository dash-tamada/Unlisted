import { ShieldCheck, Users, Ticket, Headphones } from "lucide-react";

const ITEMS = [
  { icon: ShieldCheck, title: "Secure & Trusted", description: "Verified organizers & secure booking" },
  { icon: Users, title: "Thousands of Events", description: "Discover events that inspire you" },
  { icon: Ticket, title: "Easy Booking", description: "Quick & hassle-free experience" },
  { icon: Headphones, title: "24/7 Support", description: "We're here to help anytime" },
];

export function TrustBadges() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-10 pt-2 sm:px-6">
      <div className="grid grid-cols-1 gap-6 rounded-2xl border border-mist-200 bg-white/70 p-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {ITEMS.map(({ icon: Icon, title, description }) => (
          <div key={title} className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#7A2E45]/10 text-[#521B2D]">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-900">{title}</p>
              <p className="text-xs text-ink-500">{description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
