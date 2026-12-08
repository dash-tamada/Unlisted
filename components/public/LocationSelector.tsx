"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Briefcase, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import type { StorefrontLocation } from "@/lib/public-campaigns";

/** Header row that lets a visitor pick which ASBL property they're near —
 *  icon + selected property name + its address, with a dropdown of every
 *  property currently in use across live campaigns (see
 *  lib/public-campaigns.ts). Picking one filters the homepage down to
 *  campaigns tagged with that property (see StorefrontHome); picking "All
 *  Locations" clears the filter. Only rendered when there's at least one
 *  location to pick from.
 *
 *  `variant` controls which surface this renders on: "onOrange" (white
 *  text + plain pin icon) for the mobile header, where this row sits
 *  directly on the orange banner; "onCream" (dark text + orange briefcase
 *  badge) for the desktop/tablet header's cream shelf panel below the
 *  banner — the original desktop treatment, unchanged by the mobile work;
 *  "onGlass" (light text on the storefront dark-theme redesign's glass
 *  header — see StorefrontHeader.tsx). */
export function LocationSelector({
  locations,
  selected,
  onChange,
  variant = "onOrange",
}: {
  locations: StorefrontLocation[];
  selected: string | null;
  onChange: (name: string | null) => void;
  variant?: "onOrange" | "onCream" | "onGlass";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const selectedLocation = locations.find((l) => l.name === selected) || null;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl text-left transition-colors",
          variant === "onOrange" && "py-1 hover:bg-white/[0.06]",
          variant === "onCream" && "px-1 py-1 hover:bg-black/[0.03]",
          variant === "onGlass" && "px-1 py-1 hover:bg-white/[0.06]"
        )}
      >
        {variant === "onOrange" && <MapPin className="h-5 w-5 shrink-0 text-on-primary-container" />}
        {variant === "onCream" && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
            <Briefcase className="h-4 w-4" />
          </span>
        )}
        {variant === "onGlass" && <MapPin className="h-4 w-4 shrink-0 text-primary" />}
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "flex items-center gap-1 truncate text-[15px] font-bold",
              variant === "onOrange" && "text-[17px] text-on-primary-container sm:text-lg",
              variant === "onCream" && "text-on-surface",
              variant === "onGlass" && "text-sm font-label-md text-on-surface"
            )}
          >
            {selectedLocation ? selectedLocation.name : "All Locations"}
            {(variant === "onCream" || variant === "onGlass") && (
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 shrink-0 transition-transform",
                  variant === "onGlass" ? "text-on-surface-variant" : "text-on-surface-variant",
                  open && "rotate-180"
                )}
              />
            )}
          </span>
          <span
            className={cn(
              "block truncate text-sm",
              variant === "onOrange" && "text-on-primary-container/85",
              variant === "onCream" && "text-xs text-on-surface-variant",
              variant === "onGlass" && "text-xs text-on-surface-variant"
            )}
          >
            {selectedLocation?.address || "Browsing events across every property"}
          </span>
        </span>
        {variant === "onOrange" && (
          <ChevronDown className={`h-4 w-4 shrink-0 text-on-primary-container transition-transform ${open ? "rotate-180" : ""}`} />
        )}
      </button>

      {open && (
        <div
          className={cn(
            "absolute left-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-sm rounded-2xl p-2",
            variant === "onGlass" ? "glass-panel shadow-2xl" : "border border-mist-200 bg-white shadow-xl"
          )}
        >
          <button
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className={
              variant === "onGlass"
                ? `flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    !selected ? "bg-primary-container/20 text-primary" : "text-on-surface-variant hover:bg-white/[0.06]"
                  }`
                : `flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    !selected ? "bg-primary-container/15 text-primary" : "text-on-surface-variant hover:bg-surface-container-high"
                  }`
            }
          >
            All Locations
          </button>
          {locations.map((loc) => (
            <button
              key={loc.name}
              onClick={() => {
                onChange(loc.name);
                setOpen(false);
              }}
              className={
                variant === "onGlass"
                  ? `flex w-full flex-col items-start rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected === loc.name ? "bg-primary-container/20" : "hover:bg-white/[0.06]"
                    }`
                  : `flex w-full flex-col items-start rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected === loc.name ? "bg-primary-container/15" : "hover:bg-surface-container-high"
                    }`
              }
            >
              <span
                className={cn(
                  "text-sm font-medium",
                  variant === "onGlass"
                    ? selected === loc.name ? "text-primary" : "text-on-surface"
                    : selected === loc.name ? "text-primary" : "text-on-surface"
                )}
              >
                {loc.name}
              </span>
              {loc.address && (
                <span className={cn("truncate text-xs", variant === "onGlass" ? "text-on-surface-variant" : "text-on-surface-variant")}>
                  {loc.address}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
