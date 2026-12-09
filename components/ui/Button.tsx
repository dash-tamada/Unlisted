"use client";

import { ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/cn";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-brand-500 text-mist-100 hover:bg-brand-700 ring-1 ring-inset ring-gold-500/0 hover:ring-gold-500/40 active:scale-[0.98] disabled:hover:bg-brand-500",
  secondary:
    "bg-white text-ink-900 border border-mist-300 hover:border-gold-500/60 hover:bg-mist-50 active:scale-[0.98]",
  ghost: "bg-transparent text-ink-700 hover:bg-mist-100 active:scale-[0.98]",
  danger: "bg-danger/10 text-danger hover:bg-danger/15 active:scale-[0.98]",
  subtle: "bg-brand-50 text-brand-700 hover:bg-brand-100 active:scale-[0.98]",
};

const sizeClasses: Record<Size, string> = {
  sm: "text-[13px] px-3.5 py-2 rounded-md gap-1.5",
  md: "text-[13px] px-5 py-2.5 rounded-md gap-2 tracking-[0.01em]",
  lg: "text-sm px-6 py-3.5 rounded-md gap-2.5 tracking-[0.02em]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center font-medium transition-all duration-200 ease-out",
          "disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
