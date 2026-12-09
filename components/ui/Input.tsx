import { InputHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, error, ...props }, ref) => {
  return (
    <div className="w-full">
      <input
        ref={ref}
        className={cn(
          "w-full rounded-md border bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50",
          "transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-gold-500/25 focus:border-gold-500",
          error ? "border-danger/50" : "border-mist-300",
          className
        )}
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
});
Input.displayName = "Input";
