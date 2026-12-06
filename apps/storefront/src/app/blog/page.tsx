import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BlogPagination, blogPageHref } from "@/components/blog/blog-pagination";
import { ConsultCta } from "@/components/blog/consult-cta";
import { POST_GRID, PostCard, PostCardSkeleton } from "@/components/blog/post-card";
import { EmptyState } from "@/components/store/catalog/product-grid";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { BLOG_PER_PAGE, getBlogList } from "@/lib/blog";
import { site } from "@/content/site";

const DESCRIPTION =
  "Articles from the doctors at Keva Ayurveda: diet, daily routine, Panchakarma and Ayurvedic care for common conditions.";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** 1 when there is no `page`; null when it is not a whole number above 0. */
function parsePage(value: string | undefined): number | null {
  if (value === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;
}

/** Page 1 is `/blog`; later pages have their own canonical so search engines can reach older posts through them. */
export async function generateMetadata({ searchParams }: PageProps<"/blog">): Promise<Metadata> {
  const page = parsePage(first((await searchParams).page)) ?? 1;
  const title = page > 1 ? `Blog: Page ${page}` : "Blog";
  const canonical = blogPageHref(page);
  return {
    title,
    description: DESCRIPTION,
    alternates: { canonical },
    openGraph: { type: "website", title: `${title} | ${site.name}`, description: DESCRIPTION, url: canonical, siteName: site.name },
  };
}

/** Everything that depends on `?page`; streams in behind the skeleton on a direct visit. */
async function BlogResults({ searchParams }: Pick<PageProps<"/blog">, "searchParams">) {
  const raw = first((await searchParams).page);
  const page = parsePage(raw);
  // `?page=abc`, `?page=0` and `?page=1` are also turned away earlier, with a real HTTP redirect, in src/proxy.ts.
  if (page === null || raw === "1") redirect("/blog");

  const list = await getBlogList(page);
  const items = list?.items ?? [];
  // Past the last page (or an empty later page): back to the start.
  if (page > 1 && (!list || page > list.pageCount || !items.length)) redirect("/blog");

  if (!items.length) {
    return (
      <EmptyState title="Articles are on their way" action={<CtaLink href="/">Back to home</CtaLink>}>
        Our doctors are writing for this page. Please check back soon.
      </EmptyState>
    );
  }

  return (
    <>
      <ul aria-label={page > 1 ? `Articles, page ${page}` : "Latest articles"} className={POST_GRID}>
        {items.map((post, i) => (
          <li key={post.slug}>
            <PostCard post={post} eager={i < 3} />
          </li>
        ))}
      </ul>
      <BlogPagination page={page} pageCount={list?.pageCount ?? 1} />
    </>
  );
}

function BlogResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading articles" className={POST_GRID}>
      {Array.from({ length: Math.min(6, BLOG_PER_PAGE) }, (_, i) => (
        <PostCardSkeleton key={i} />
      ))}
    </div>
  );
}

export default function BlogPage({ searchParams }: PageProps<"/blog">) {
  return (
    <>
      <section className="pb-10 pt-12 sm:pt-16 lg:pt-20">
        <Container className="max-w-4xl text-center">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">From our doctors</p>
          <h1 className="mt-4 text-balance font-display text-4xl font-semibold leading-[1.05] text-forest-900 sm:text-6xl">
            Blog
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">
            Practical Ayurveda for everyday health: food and routine, Panchakarma, and how our doctors treat common
            conditions.
          </p>
        </Container>
      </section>

      <section aria-label="Articles" className="pb-16 sm:pb-24">
        <Container>
          <Suspense fallback={<BlogResultsSkeleton />}>
            <BlogResults searchParams={searchParams} />
          </Suspense>
        </Container>
      </section>

      <ConsultCta />
    </>
  );
}
