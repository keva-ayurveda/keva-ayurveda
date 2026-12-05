"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

const control =
  "h-12 w-full min-w-0 rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base text-forest-950 shadow-[inset_0_1px_2px_rgb(13_31_23/0.04)] transition-[border-color,box-shadow] placeholder:text-ink-soft/60 hover:border-forest-900/35 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-60";

interface FieldShell {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  /** Extra live content under the control, e.g. the PIN code delivery check. */
  status?: ReactNode;
}

function Shell({
  id,
  label,
  error,
  hint,
  optional,
  className,
  status,
  errorId,
  hintId,
  children,
}: FieldShell & { id: string; errorId: string; hintId: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-forest-950">
        {label}
        {optional && <span className="font-normal text-ink-soft"> (optional)</span>}
      </label>
      {children}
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
  prefix,
  ...input
}: FieldShell & { prefix?: string } & Omit<ComponentProps<"input">, "prefix" | "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, errorId, hintId }}>
      <div className="relative">
        {prefix && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center border-r border-forest-900/15 pr-3 pl-4 text-base text-ink-soft"
          >
            {prefix}
          </span>
        )}
        <input
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(control, prefix && "pl-[4.25rem]")}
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
  children,
  ...select
}: FieldShell & Omit<ComponentProps<"select">, "className">) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Shell {...{ id, label, error, hint, optional, className, status, errorId, hintId }}>
      <div className="relative">
        <select
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          required={!optional}
          className={cn(control, "cursor-pointer appearance-none pr-10")}
          {...select}
        >
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-soft" />
      </div>
    </Shell>
  );
}
