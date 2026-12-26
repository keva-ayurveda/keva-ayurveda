"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/cn";

/** The ranges a real reading falls in; the boxes' `min`/`max` say the same, this checks what was typed. */
const HEIGHT_CM = { min: 50, max: 250 };
const WEIGHT_KG = { min: 10, max: 300 };

/** A short message when a typed value is outside its range; "" while the box is empty or the value is fine. */
function rangeError(raw: string, range: { min: number; max: number }, unit: string): string {
  if (raw.trim() === "") return "";
  const n = Number(raw);
  return Number.isFinite(n) && n >= range.min && n <= range.max ? "" : `Enter a value between ${range.min} and ${range.max} ${unit}.`;
}

/** Simple BMI check (metric). The result is a general guide only. */
export function BmiCalculator() {
  const id = useId();
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const heightError = rangeError(height, HEIGHT_CM, "cm");
  const weightError = rangeError(weight, WEIGHT_KG, "kg");
  const h = Number(height) / 100;
  const w = Number(weight);
  const valid = h > 0 && w > 0 && !heightError && !weightError;
  const bmi = valid ? w / (h * h) : null;
  const band =
    bmi === null ? null : bmi < 18.5 ? "Below healthy range" : bmi < 25 ? "Healthy range" : bmi < 30 ? "Above healthy range" : "Well above healthy range";

  const field =
    "h-11 w-full rounded-xl border border-forest-900/15 bg-white/80 px-3 font-sans text-sm text-forest-900 focus:border-forest-900 focus:outline-none focus:ring-2 focus:ring-sage aria-invalid:border-destructive";
  const message = "mt-1 text-xs font-normal text-destructive";

  return (
    // desktop: title, the two fields and the result in one row; they stack on smaller screens
    <div className="grid gap-5 rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-8 lg:grid-cols-[auto_1fr_1fr_1.3fr] lg:items-end lg:gap-6 lg:px-8 lg:py-6">
      <div className="lg:self-center">
        <h3 className="font-display text-2xl font-semibold text-forest-900">BMI calculator</h3>
        <p className="mt-1 text-sm text-ink-soft">Height and weight in metric units.</p>
      </div>
      <label className="block text-sm font-medium text-forest-900">
        Height (cm)
        <input
          type="number"
          inputMode="decimal"
          min={HEIGHT_CM.min}
          max={HEIGHT_CM.max}
          value={height}
          onChange={(e) => setHeight(e.target.value)}
          aria-invalid={!!heightError || undefined}
          aria-describedby={heightError ? `${id}-height-error` : undefined}
          className={cn(field, "mt-1.5")}
        />
        {heightError && (
          <span id={`${id}-height-error`} className={cn(message, "block")}>
            {heightError}
          </span>
        )}
      </label>
      <label className="block text-sm font-medium text-forest-900">
        Weight (kg)
        <input
          type="number"
          inputMode="decimal"
          min={WEIGHT_KG.min}
          max={WEIGHT_KG.max}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          aria-invalid={!!weightError || undefined}
          aria-describedby={weightError ? `${id}-weight-error` : undefined}
          className={cn(field, "mt-1.5")}
        />
        {weightError && (
          <span id={`${id}-weight-error`} className={cn(message, "block")}>
            {weightError}
          </span>
        )}
      </label>
      <div className="flex min-h-11 items-center rounded-2xl bg-sage-100 px-5 py-3 lg:rounded-xl lg:py-0" aria-live="polite">
        {bmi === null ? (
          <p className="text-sm text-ink-soft">Your BMI will appear here.</p>
        ) : (
          <p className="font-sans text-forest-900">
            <span className="text-2xl font-semibold tabular-nums">{bmi.toFixed(1)}</span>
            <span className="ml-3 text-sm font-medium">{band}</span>
          </p>
        )}
      </div>
    </div>
  );
}
