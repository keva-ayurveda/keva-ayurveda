import Image from "next/image";
import Link from "next/link";
import { Clock, Leaf } from "lucide-react";
import type { BlogPostSummary } from "@store/storefront-kit";
import { canOptimiseImage, formatBlogDate } from "@/lib/blog";
import { cn } from "@/lib/cn";

/** One post in a list: cover, title, excerpt, date and reading time. The whole card is one link. */
export function PostCard({
  post,
  headingLevel: Heading = "h2",
  // One image width per layout: phone 1 column, tablet 2, laptop 3, desktop 3 at the page's full width.
  sizes = "(min-width: 1152px) 336px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  eager = false,
  className,
}: {
  post: BlogPostSummary;
  headingLevel?: "h2" | "h3";
  sizes?: string;
  /** Load the cover straight away (first row of the list). */
  eager?: boolean;
  className?: string;
}) {
  const date = formatBlogDate(post.publishedAt);
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-forest-900/10 bg-white/75 shadow-soft transition-[translate,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "hover:-translate-y-1 hover:border-sage/60 hover:shadow-lift motion-reduce:hover:translate-y-0",
        "has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-4 has-[[data-card-link]:focus-visible]:outline-gold-500",
        className,
      )}
    >
      {/* Fixed 16:9 box, so the card keeps its height while the cover loads. */}
      <div className="relative aspect-[16/9] overflow-hidden bg-sage-100">
        {post.coverImage ? (
          <Image
            src={post.coverImage}
            alt=""
            fill
            sizes={sizes}
            loading={eager ? "eager" : "lazy"}
            unoptimized={!canOptimiseImage(post.coverImage)}
            className="object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
          />
        ) : (
          <span aria-hidden className="absolute inset-0 grid place-items-center text-forest-900/35">
            <Leaf className="size-10" strokeWidth={1.25} />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Heading className="line-clamp-2 font-display text-[1.0625rem] font-semibold leading-snug tracking-tight text-forest-900">
          <Link
            href={`/blog/${post.slug}`}
            data-card-link
            className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-gold-700"
          >
            {post.title}
          </Link>
        </Heading>
        {post.excerpt && (
          <p className="line-clamp-2 text-sm leading-relaxed text-ink-soft">
            {/* Imported excerpts end in WordPress's " […]"; show a plain ellipsis on cards. */}
            {post.excerpt.replace(/\s*\[(?:…|\.\.\.)\]$/, '…')}
          </p>
        )}
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[13px] text-ink-soft">
          {date && <time dateTime={post.publishedAt}>{date}</time>}
          {post.readingMinutes ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock aria-hidden className="size-3.5" strokeWidth={1.75} />
              {post.readingMinutes} min read
            </span>
          ) : null}
        </p>
      </div>
    </article>
  );
}

/** Same footprint as a card, for the loading state. */
export function PostCardSkeleton() {
  return (
    <div aria-hidden className="overflow-hidden rounded-2xl border border-forest-900/10 bg-white/60">
      <div className="aspect-[16/9] animate-pulse bg-sage-100 motion-reduce:animate-none" />
      <div className="space-y-2.5 p-4">
        <div className="h-3 w-24 rounded-full bg-forest-900/10" />
        <div className="h-5 w-11/12 rounded-full bg-forest-900/10" />
        <div className="h-5 w-2/3 rounded-full bg-forest-900/10" />
        <div className="h-4 w-full rounded-full bg-forest-900/5" />
        <div className="h-4 w-1/2 rounded-full bg-forest-900/5" />
      </div>
    </div>
  );
}

/** Three cards a row on a laptop, in a column narrower than the page so each card stays small. */
export const POST_GRID = "mx-auto grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3";
