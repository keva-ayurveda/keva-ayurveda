import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { BlogPagination, listPageHref } from "@/components/blog/blog-pagination";
import { ConsultCta } from "@/components/blog/consult-cta";
import { POST_GRID, PostCard, PostCardSkeleton } from "@/components/blog/post-card";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { EmptyState } from "@/components/store/catalog/product-grid";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { BLOG_PER_PAGE, categoryParams, getBlogCategory } from "@/lib/blog";
import { site } from "@/content/site";

/*
 * /category/<slug>: the WordPress category archives, kept at the same path (05 SEO plan, "URL mapping":
 * category pages are preserved, each with an intro). The intro is the category's description, written
 * in admin under Blog → Categories; until one is written the page shows none, as WordPress does today.
 *
 * As on the post page, `params` is awaited at the top so an unknown category is a real 404. Only the
 * `?page` part streams behind Suspense, as on /blog. Old `/category/<slug>/page/<n>/` URLs reach
 * `?page=<n>` through src/proxy.ts.
 */
export async function generateStaticParams() {
  return categoryParams();
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** 1 when there is no `page`; null when it is not a whole number above 0. */
function parsePage(value: string | undefined): number | null {
  if (value === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;
}

const descriptionOf = (name: string, intro: string | null) =>
  (intro || `Articles on ${name} from the doctors at ${site.name}.`).slice(0, 160);

export async function generateMetadata({ params, searchParams }: PageProps<"/category/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const data = await getBlogCategory(slug, 1);
  if (!data) return { robots: { index: false, follow: true } };
  const page = parsePage(first((await searchParams).page)) ?? 1;
  const base = `/category/${data.category.slug}`;
  // "Panchakarma Archives", as WordPress titles these pages.
  const title = page > 1 ? `${data.category.name} Archives: Page ${page}` : `${data.category.name} Archives`;
  const description = descriptionOf(data.category.name, data.category.description);
  return {
    title,
    description,
    alternates: { canonical: listPageHref(base, page) },
    // A category with no published posts yet is a thin page: keep it out of the index until it has some.
    ...(data.total === 0 ? { robots: { index: false, follow: true } } : {}),
    openGraph: { type: "website", title: `${title} | ${site.name}`, description, url: listPageHref(base, page), siteName: site.name },
  };
}

async function CategoryResults({ slug, searchParams }: { slug: string } & Pick<PageProps<"/category/[slug]">, "searchParams">) {
  const base = `/category/${slug}`;
  const raw = first((await searchParams).page);
  const page = parsePage(raw);
  if (page === null || raw === "1") redirect(base);

  const data = await getBlogCategory(slug, page);
  const items = data?.items ?? [];
  // Past the last page: back to the first.
  if (page > 1 && (!data || page > data.pageCount || !items.length)) redirect(base);

  if (!items.length) {
    return (
      <EmptyState title="No articles here yet" action={<CtaLink href="/blog">See all articles</CtaLink>}>
        Our doctors are writing for this topic. Please check back soon.
      </EmptyState>
    );
  }

  return (
    <>
      <ul aria-label={page > 1 ? `Articles, page ${page}` : "Articles"} className={POST_GRID}>
        {items.map((post, i) => (
          <li key={post.slug}>
            <PostCard post={post} eager={i < 3} />
          </li>
        ))}
      </ul>
      <BlogPagination page={page} pageCount={data?.pageCount ?? 1} base={base} label={`${data?.category.name ?? "Category"} pages`} />
    </>
  );
}

function CategoryResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading articles" className={POST_GRID}>
      {Array.from({ length: Math.min(6, BLOG_PER_PAGE) }, (_, i) => (
        <PostCardSkeleton key={i} />
      ))}
    </div>
  );
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/category/[slug]">) {
  const { slug } = await params;
  const data = await getBlogCategory(slug, 1);
  if (!data) notFound();
  const { category } = data;

  return (
    <>
      <section className="pb-8 sm:pb-10 pt-8 sm:pt-12">
        <Container>
          <Breadcrumbs
            className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
            items={[
              { name: "Home", href: "/" },
              { name: "Blog", href: "/blog" },
              { name: category.name, href: `/category/${category.slug}` },
            ]}
          />
        </Container>
        <Container className="mt-6 max-w-4xl text-center sm:mt-10">
          <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-forest-900 sm:text-6xl">
            {category.name}
          </h1>
          {category.description && (
            <p className="mx-auto mt-6 max-w-2xl whitespace-pre-line text-base leading-relaxed text-ink-soft sm:text-lg">
              {category.description}
            </p>
          )}
        </Container>
      </section>

      <section aria-label="Articles" className="pb-11 sm:pb-24">
        <Container>
          <Suspense fallback={<CategoryResultsSkeleton />}>
            <CategoryResults slug={category.slug} searchParams={searchParams} />
          </Suspense>
        </Container>
      </section>

      <ConsultCta />
    </>
  );
}
