import { cn } from "@/lib/cn";

type Tone = "live" | "draft" | "neutral" | "gold" | "danger";

const toneClasses: Record<Tone, string> = {
  live: "bg-success/10 text-success",
  draft: "bg-mist-200 text-ink-600",
  neutral: "bg-brand-50 text-brand-700",
  gold: "bg-gold-400/15 text-gold-600",
  danger: "bg-danger/10 text-danger",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        toneClasses[tone]
      )}
    >
      {tone === "live" && <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />}
      {children}
    </span>
  );
}
