"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

function useCountUp(target: number, durationMs = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf: number;
    const start = performance.now();
    const from = 0;
    function tick(now: number) {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);
  return value;
}

export function StatCard({
  label,
  value,
  icon: Icon,
  accent = "brand",
  index = 0,
  prefix,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  accent?: "brand" | "success" | "gold" | "ink";
  index?: number;
  /** Optional short prefix rendered before the animated number, e.g. "₹" for revenue cards. */
  prefix?: string;
}) {
  const animated = useCountUp(value);

  // Accent now only tints the thin top rule and the icon — the card itself
  // stays ivory-on-white so a row of stats reads as one calm band.
  const accentClasses: Record<string, { rule: string; icon: string }> = {
    brand: { rule: "bg-brand-500", icon: "text-brand-500" },
    success: { rule: "bg-success", icon: "text-success" },
    gold: { rule: "bg-gold-500", icon: "text-gold-600" },
    ink: { rule: "bg-ink-700", icon: "text-ink-600" },
  };
  const tone = accentClasses[accent];

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: index * 0.06, ease: [0.16, 1, 0.3, 1] }}
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-md border border-mist-200 bg-white p-4 sm:p-5transition-colors duration-300 hover:border-gold-500/50"
    >
      <span aria-hidden className={cn("absolute inset-x-0 top-0 h-[2px] opacity-80", tone.rule)} />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-500 sm:tracking-[0.24em]">{label}</p>
        <Icon className={cn("h-4 w-4 shrink-0", tone.icon)} strokeWidth={1.5} />
      </div>
      {/* mt-auto keeps numbers on one baseline across a row even when a
          long label wraps to two lines. */}
      <p className="mt-auto pt-4 font-display text-[1.875rem] font-semibold sm:text-[2.5rem] leading-none tracking-tight text-ink-900 tabular-nums">
        {prefix && <span className="mr-0.5 align-top text-xl text-ink-500">{prefix}</span>}
        {animated.toLocaleString()}
      </p>
    </motion.div>
  );
}
