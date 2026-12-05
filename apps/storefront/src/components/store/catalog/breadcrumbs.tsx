import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/** Visible trail; the last item is the current page. Matching BreadcrumbList JSON-LD is rendered by the page. */
export function Breadcrumbs({ items, className }: { items: { name: string; href: string }[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("text-sm", className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink-soft">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={item.href} className="flex min-w-0 items-center gap-1.5">
              {last ? (
                <span aria-current="page" className="line-clamp-1 font-medium text-forest-900">
                  {item.name}
                </span>
              ) : (
                <>
                  <Link href={item.href} className="rounded-sm underline-offset-4 transition-colors hover:text-gold-700 hover:underline">
                    {item.name}
                  </Link>
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-forest-900/40" />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
