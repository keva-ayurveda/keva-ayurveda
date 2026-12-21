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
  errorId,
  hintId,
  children,
}: FieldShell & { id: string; errorId: string; hintId: string; children: ReactNode }) {
  const title = (
    <label
      htmlFor={id}
      className={onLine ? lineLabel : cn("block font-medium text-forest-950", compact ? "mb-1 text-[13px]" : "mb-1.5 text-sm")}
    >
      {label}
      {optional && <span className="font-normal text-ink-soft"> (optional)</span>}
    </label>
  );
  return (
    <div className={cn(onLine && "pt-2.5", className)}>
      {onLine ? (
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
      {error ? (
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
  prefix,
  ...input
}: FieldShell & { prefix?: string } & Omit<ComponentProps<"input">, "prefix" | "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, compact, onLine, errorId, hintId }}>
      <div className="relative">
        {prefix && (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 flex items-center border-r border-forest-900/15 text-ink-soft",
              compact ? "pr-2.5 pl-3.5 text-base lg:text-sm" : "pr-3 pl-4 text-base",
            )}
          >
            {prefix}
          </span>
        )}
        <input
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(control, compact ? sizes.compact : sizes.default, prefix && (compact ? "pl-[4rem] lg:pl-[3.5rem]" : "pl-[4.25rem]"))}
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
  children,
  ...select
}: FieldShell & Omit<ComponentProps<"select">, "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, compact, onLine, errorId, hintId }}>
      <div className="relative">
        <select
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(control, compact ? sizes.compact : sizes.default, "cursor-pointer appearance-none pr-10")}
          {...select}
        >
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-soft" />
      </div>
    </Shell>
  );
}
