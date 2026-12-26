import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

/** Page 1 is the bare list path; later pages add `?page=n`. Used for /blog and each /category/<slug>. */
export const listPageHref = (base: string, page: number) => (page <= 1 ? base : `${base}?page=${page}`);
export const blogPageHref = (page: number) => listPageHref("/blog", page);

/** 1 … 4 5 6 … 17: first, last, and the current page with one neighbour each side. */
export function pageWindow(current: number, count: number): (number | "gap")[] {
  const wanted = new Set([1, count, current - 1, current, current + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const [i, p] of pages.entries()) {
    const prev = pages[i - 1];
    // A single missing page is shown as itself; a longer run becomes an ellipsis.
    if (prev !== undefined && p - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && p - prev > 2) out.push("gap");
    out.push(p);
  }
  return out;
}

/* 44px targets (the shadcn default is 32px), the site's pill shape, and the palette's AA text colours. */
const LINK =
  "size-11 rounded-full text-[0.9375rem] font-medium text-forest-900 cursor-pointer transition-colors duration-200 hover:bg-sage-100";
const ACTIVE = "border-forest-900 bg-forest-900 text-ivory hover:bg-forest-900 hover:text-ivory";
const STEP = "h-11 w-auto min-w-11 gap-1.5 rounded-full px-3 sm:px-4";

/** Numbered pagination for /blog or a category (`base`). Renders nothing for a single page. */
export function BlogPagination({
  page,
  pageCount,
  base = "/blog",
  label = "Blog pages",
}: {
  page: number;
  pageCount: number;
  base?: string;
  label?: string;
}) {
  if (pageCount <= 1) return null;
  const href = (p: number) => listPageHref(base, p);
  return (
    <Pagination aria-label={label} className="mt-8 sm:mt-16">
      <PaginationContent className="flex-wrap justify-center gap-1 sm:gap-1.5">
        {page > 1 && (
          <PaginationItem>
            <PaginationPrevious href={href(page - 1)} rel="prev" className={`${LINK} ${STEP}`} />
          </PaginationItem>
        )}
        {pageWindow(page, pageCount).map((p, i) =>
          p === "gap" ? (
            <PaginationItem key={`gap-${i}`}>
              <PaginationEllipsis className="size-8 text-ink-soft sm:size-11" />
            </PaginationItem>
          ) : (
            <PaginationItem key={p}>
              <PaginationLink
                href={href(p)}
                isActive={p === page}
                aria-label={p === page ? `Page ${p}, current page` : `Go to page ${p}`}
                className={p === page ? `${LINK} ${ACTIVE}` : LINK}
              >
                {p}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        {page < pageCount && (
          <PaginationItem>
            <PaginationNext href={href(page + 1)} rel="next" className={`${LINK} ${STEP}`} />
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}
