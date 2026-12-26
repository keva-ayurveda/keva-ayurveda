"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

/** Height, padding and type size of a control: the default (checkout) and the compact one (short forms on content pages). */
const sizes = {
  default: "h-12 px-4 text-base",
  // 16px text on phones keeps iOS from zooming in when a field is tapped; smaller from large screens up.
  compact: "h-10 px-3.5 text-base lg:text-sm",
};

const control =
  "w-full min-w-0 rounded-xl border border-forest-900/20 bg-white/80 text-forest-950 shadow-[inset_0_1px_2px_rgb(13_31_23/0.04)] transition-[border-color,box-shadow] placeholder:text-ink-soft/60 hover:border-forest-900/35 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * The plain look (the Keva consultation form, 26 Dec 2026): the title on the box's top border line, small corners,
 * the card's own colour, a light border, and a one-line error whose space is always kept so it never moves the
 * form. Focus is quiet: a slightly darker border and a soft shadow, no coloured ring.
 */
const plainControl =
  "rounded-md border-forest-900/12 bg-transparent shadow-none placeholder:text-ink-soft/70 hover:border-forest-900/25 focus:border-forest-900/40 focus:shadow-[0_3px_12px_-3px_rgb(13_31_23/0.22)] focus-visible:ring-0";

/**
 * A label that sits on the control's top border line, cutting through it. Its parent must be `relative` and wrap
 * the control; leave room above (`pt-2.5`) for the half that rises over the border. A label too long for one
 * line keeps its first line on the border and runs on inside the control, which then needs top padding for it.
 */
export const lineLabel =
  "absolute top-0 left-5 z-10 max-w-[calc(100%-2.5rem)] -translate-y-2 rounded-sm bg-white px-1.5 text-[13px] leading-4 font-medium text-forest-950";

interface FieldShell {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  /** Extra live content under the control, e.g. the PIN code delivery check. */
  status?: ReactNode;
  /** Shorter control, smaller label and tighter spacing. Off by default (the checkout's size). */
  compact?: boolean;
  /** Put the label on the control's top border line instead of above it. */
  onLine?: boolean;
  /** The plain look: title on the border line, light transparent box, one-line error (see `plainControl`). */
  plain?: boolean;
}

function Shell({
  id,
  label,
  error,
  hint,
  optional,
  className,
  status,
  compact,
  onLine,
  plain,
  errorId,
  hintId,
  children,
}: FieldShell & { id: string; errorId: string; hintId: string; children: ReactNode }) {
  // The plain look carries its title on the border line too.
  const line = onLine || plain;
  const title = (
    <label
      htmlFor={id}
      className={
        line ? lineLabel : cn("block font-medium text-forest-950", compact ? "mb-1 text-[13px]" : "mb-1.5 text-sm")
      }
    >
      {label}
      {optional && <span className="font-normal text-ink-soft"> (optional)</span>}
    </label>
  );
  return (
    <div className={cn(line && "pt-2.5", className)}>
      {line ? (
        <div className="relative">
          {title}
          {children}
        </div>
      ) : (
        <>
          {title}
          {children}
        </>
      )}
      {plain ? (
        <p
          id={error ? errorId : hint ? hintId : undefined}
          className={cn(
            "mt-0.5 h-4 truncate px-1 text-xs leading-4 sm:mt-1 sm:px-4",
            error ? "text-destructive" : "text-ink-soft",
          )}
        >
          {error || hint}
        </p>
      ) : error ? (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1.5 text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
      {status}
    </div>
  );
}

/** A labelled text input with its hint or error tied to it for screen readers. */
export function TextField({
  label,
  error,
  hint,
  optional,
  className,
  status,
  compact,
  onLine,
  plain,
  prefix,
  prefixChoice,
  ...input
}: FieldShell & {
  prefix?: string;
  /**
   * Makes the prefix a list to choose from (a country code): the prefix text shows, a native select lies over it.
   * `prefix` is then the chosen entry as shown, e.g. "+971".
   */
  prefixChoice?: {
    label: string;
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
    disabled?: boolean;
  };
} & Omit<ComponentProps<"input">, "prefix" | "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const datePlaceholder = plain && input.type === "date" && !input.value && !!input.placeholder;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, compact, onLine, plain, errorId, hintId }}>
      <div className="group/field relative">
        {/* A date box shows "dd/mm/yyyy", not a placeholder: in the plain look the placeholder is laid over it, and
            steps aside while the box has focus, when the browser shows its own dd/mm/yyyy to type into. */}
        {datePlaceholder && (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 flex items-center text-ink-soft/70 group-focus-within/field:hidden",
              compact ? "pl-3.5 text-base lg:text-sm" : "pl-4 text-base",
            )}
          >
            {input.placeholder}
          </span>
        )}
        {prefix && prefixChoice ? (
          <span className="absolute inset-y-0 left-0 flex items-center gap-1 border-r border-forest-900/15 pr-2.5 pl-4 text-base text-ink-soft has-[:focus-visible]:text-forest-950">
            <span aria-hidden>{prefix}</span>
            <ChevronDown aria-hidden className="size-3.5" />
            <select
              aria-label={prefixChoice.label}
              value={prefixChoice.value}
              disabled={prefixChoice.disabled}
              onChange={(e) => prefixChoice.onChange(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
            >
              {prefixChoice.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </span>
        ) : (
          prefix && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-y-0 left-0 flex items-center border-r border-forest-900/15 text-ink-soft",
                compact ? "pr-2.5 pl-3.5 text-base lg:text-sm" : "pr-3 pl-4 text-base",
              )}
            >
              {prefix}
            </span>
          )
        )}
        <input
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(
            control,
            compact ? sizes.compact : sizes.default,
            prefix && (compact ? "pl-[4rem] lg:pl-[3.5rem]" : "pl-[4.25rem]"),
            plain && plainControl,
            // iPhone Safari gives a native date box its own minimum width, wider than its column on small screens
            input.type === "date" && "appearance-none [&::-webkit-date-and-time-value]:text-left",
            datePlaceholder && "text-transparent focus:text-forest-950",
          )}
          // The chooser's width follows its text ("+91", "+971"): the text, the arrow, its padding, then a gap.
          style={prefix && prefixChoice ? { paddingLeft: `calc(${prefix.length}ch + 3.5rem)` } : undefined}
          {...input}
        />
      </div>
    </Shell>
  );
}

/** A labelled native select (best on phones: the OS picker, with type-to-jump). */
export function SelectField({
  label,
  error,
  hint,
  optional,
  className,
  status,
  compact,
  onLine,
  plain,
  children,
  ...select
}: FieldShell & Omit<ComponentProps<"select">, "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, compact, onLine, plain, errorId, hintId }}>
      <div className="relative">
        <select
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(
            control,
            compact ? sizes.compact : sizes.default,
            "cursor-pointer appearance-none pr-10",
            plain && plainControl,
            plain && !select.value && "text-ink-soft/70",
            plain && "truncate",
          )}
          {...select}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-soft"
        />
      </div>
    </Shell>
  );
}
