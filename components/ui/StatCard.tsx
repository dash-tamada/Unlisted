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

  const accentClasses: Record<string, string> = {
    brand: "bg-brand-50 text-brand-600",
    success: "bg-success/10 text-success",
    gold: "bg-gold-400/15 text-gold-600",
    ink: "bg-ink-900/5 text-ink-700",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: index * 0.06, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-xl2 border border-mist-200/70 bg-white p-5 shadow-soft hover:shadow-card transition-shadow duration-300"
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-ink-500">{label}</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink-900 tabular-nums">
            {prefix}
            {animated.toLocaleString()}
          </p>
        </div>
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", accentClasses[accent])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </motion.div>
  );
}
