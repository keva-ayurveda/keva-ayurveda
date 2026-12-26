import { ChevronDown } from "lucide-react";
import type { PostTocEntry } from "@/lib/blog-toc";

/**
 * "Table of Contents" box above the article: one link per section, built from the post's headings
 * (src/lib/blog-toc.ts). A native <details>, open to start with; the heading folds it away.
 */
export function PostToc({ entries }: { entries: PostTocEntry[] }) {
  if (!entries.length) return null;
  return (
    <details open className="group rounded-2xl border border-forest-900/12 bg-white/70 shadow-soft">
      <summary className="flex min-h-14 cursor-pointer select-none list-none items-center gap-2 px-5 font-display text-lg font-semibold text-forest-900 sm:px-6 sm:text-xl [&::-webkit-details-marker]:hidden">
        Table of Contents
        <ChevronDown aria-hidden className="size-5 text-forest-900/50 transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <nav aria-label="Table of contents" className="pb-4">
        {/* two columns from tablet up, so a long list does not push the article far down */}
        <ol className="sm:columns-2 sm:gap-0">
          {entries.map((e) => (
            <li key={e.id} className="break-inside-avoid">
              <a
                href={`#${e.id}`}
                className="flex min-h-11 cursor-pointer items-center border-l-[3px] border-transparent px-5 py-1.5 text-[0.9375rem] leading-snug text-forest-900/85 transition-colors duration-200 hover:border-gold-500 hover:bg-sage-100/50 hover:font-medium hover:text-forest-900 focus-visible:border-gold-500 focus-visible:bg-sage-100/50 focus-visible:outline-none sm:px-6 sm:text-base"
              >
                {e.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}
