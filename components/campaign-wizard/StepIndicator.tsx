"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export function StepIndicator({
  steps,
  current,
}: {
  steps: string[];
  current: number;
}) {
  return (
    <div className="flex items-center">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <div key={label} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-2">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-all duration-300",
                  done && "bg-success text-white",
                  active && !done && "bg-ink-900 text-white ring-4 ring-ink-900/10",
                  !done && !active && "bg-mist-200 text-ink-500"
                )}
              >
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <span
                className={cn(
                  "hidden text-[11px] font-medium sm:block whitespace-nowrap",
                  active ? "text-ink-900" : "text-ink-500"
                )}
              >
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div className={cn("mx-2 h-0.5 flex-1 rounded-full transition-colors duration-300", done ? "bg-success" : "bg-mist-200")} />
            )}
          </div>
        );
      })}
    </div>
  );
}
