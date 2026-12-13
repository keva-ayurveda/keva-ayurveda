"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

/** − qty + (44px targets by default; 32px in the compact cart drawer). The number is announced politely as it changes. */
export function QuantityStepper({
  value,
  min = 1,
  max,
  label,
  onChange,
  disabled,
  size = "md",
}: {
  value: number;
  min?: number;
  max: number;
  /** What the quantity is of, for screen readers: "Quantity of Ashwagandha, 60 tablets". */
  label: string;
  onChange: (next: number) => void;
  disabled?: boolean;
  size?: "xs" | "sm" | "md";
}) {
  const btn =
    "grid cursor-pointer place-items-center rounded-full text-forest-900 transition-colors hover:bg-sage-100 active:bg-sage disabled:cursor-not-allowed disabled:text-forest-900/35 disabled:hover:bg-transparent";
  const dim = size === "xs" ? "size-8" : size === "sm" ? "size-10" : "size-11";
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center rounded-full border border-forest-900/15 bg-white/60"
    >
      <button
        type="button"
        className={cn(btn, dim)}
        aria-label="Decrease quantity"
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden className={size === "xs" ? "size-3.5" : "size-4"} />
      </button>
      <output aria-live="polite" className="min-w-6 text-center text-sm font-semibold tabular-nums text-forest-950">
        {value}
      </output>
      <button
        type="button"
        className={cn(btn, dim)}
        aria-label="Increase quantity"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden className={size === "xs" ? "size-3.5" : "size-4"} />
      </button>
    </div>
  );
}
