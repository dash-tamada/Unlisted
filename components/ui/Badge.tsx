import { cn } from "@/lib/cn";

type Tone = "live" | "draft" | "neutral" | "gold" | "danger";

const toneClasses: Record<Tone, string> = {
  live: "border-success/30 bg-success/[0.07] text-success",
  draft: "border-mist-300 bg-mist-100 text-ink-600",
  neutral: "border-brand-200 bg-brand-50 text-brand-600",
  gold: "border-gold-500/40 bg-gold-400/10 text-gold-600",
  danger: "border-danger/30 bg-danger/[0.07] text-danger",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]",
        toneClasses[tone]
      )}
    >
      {tone === "live" && <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />}
      {children}
    </span>
  );
}
