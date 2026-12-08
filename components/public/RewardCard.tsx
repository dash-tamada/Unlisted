import { Trophy } from "lucide-react";

export function RewardCard({
  title,
  description,
  badge,
}: {
  title: string;
  description?: string;
  badge?: string;
}) {
  return (
    <div className="group relative rounded-xl border border-mist-200 bg-[#F9F4EE] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-500/30 hover:shadow-[0_10px_20px_-12px_rgba(185,130,42,0.35)]">
      {badge && (
        <span className="absolute right-4 top-4 rounded-full bg-gold-400/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-gold-600">
          {badge}
        </span>
      )}
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold-400/20 text-gold-600">
        <Trophy className="h-4.5 w-4.5" />
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-ink-900">{title}</h3>
      {description && <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{description}</p>}
    </div>
  );
}
