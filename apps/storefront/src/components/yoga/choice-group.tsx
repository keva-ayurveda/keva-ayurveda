import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * A group of radio buttons in a real fieldset with a legend. Each choice is a 44px-high labelled row, so the
 * choice is always in words (never colour alone). Controlled: `value` is the chosen index or null. The `data-ph-no-capture`
 * on each input is for the health-data forms (see the notes in tracker-form.tsx).
 */
export function ChoiceGroup({
  legend,
  options,
  value,
  onChange,
  columns = false,
  disabled = false,
}: {
  legend: string;
  options: string[];
  value: number | null;
  onChange: (index: number) => void;
  columns?: boolean;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-3 text-base font-medium text-forest-900">{legend}</legend>
      <div className={cn("grid gap-2", columns && "sm:grid-cols-2")}>
        {options.map((label, i) => (
          <label
            key={label}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-forest-900/15 bg-white/75 px-4 py-2 text-[15px] text-forest-900 transition-colors duration-200 has-[:checked]:border-forest-900 has-[:checked]:bg-sage/40 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-900 motion-reduce:transition-none"
          >
            <input
              type="radio"
              name={name}
              checked={value === i}
              onChange={() => onChange(i)}
              data-ph-no-capture
              className="size-5 shrink-0 cursor-pointer accent-forest-900"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
