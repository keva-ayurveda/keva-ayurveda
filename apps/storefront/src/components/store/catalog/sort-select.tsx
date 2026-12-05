"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpDown, ChevronDown, LoaderCircle } from "lucide-react";
import { SORTS, type SortKey } from "@/lib/catalog-view";

/**
 * Sort order as a GET form: changing the select navigates at once with JavaScript, and the
 * "Apply" button keeps it working without. Other query values (the collection filter) ride along
 * as hidden fields.
 */
export function SortSelect({ value, action, keep }: { value: SortKey; action: string; keep: Record<string, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <form method="get" action={action} className="flex items-center gap-2">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label htmlFor="shop-sort" className="flex items-center gap-1.5 text-sm font-medium text-forest-900">
        {pending ? (
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <ArrowUpDown aria-hidden className="size-4" />
        )}
        Sort
      </label>
      <div className="relative">
        <select
          id="shop-sort"
          name="sort"
          defaultValue={value}
          aria-busy={pending}
          onChange={(e) => {
            const params = new URLSearchParams(keep);
            if (e.target.value !== "featured") params.set("sort", e.target.value);
            const qs = params.toString();
            start(() => router.push(qs ? `${action}?${qs}` : action, { scroll: false }));
          }}
          className="min-h-11 cursor-pointer appearance-none rounded-full border border-forest-900/15 bg-white/80 py-2 pl-4 pr-10 text-sm font-medium text-forest-900 transition-colors hover:border-sage focus-visible:border-gold-500"
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-forest-900" />
      </div>
      <noscript>
        <button type="submit" className="min-h-11 rounded-full bg-sage px-4 text-sm font-semibold text-forest-950">
          Apply
        </button>
      </noscript>
    </form>
  );
}
