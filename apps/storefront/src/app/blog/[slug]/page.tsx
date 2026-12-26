import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { sanitizeArticleHtml } from "@store/storefront-kit";
import { ConsultCta } from "@/components/blog/consult-cta";
import { PostBody } from "@/components/blog/post-body";
import { PostCard } from "@/components/blog/post-card";
import { PostToc } from "@/components/blog/post-toc";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { Container } from "@/components/ui/container";
import { blogParams, blogSeoSite, canOptimiseImage, formatBlogDate, getBlogPost } from "@/lib/blog";
import { buildPostToc } from "@/lib/blog-toc";
import { blogPostJsonLd, blogPostMetadata, readingMinutes, serializeJsonLd } from "@/lib/blog-seo";

/*
 * Every published post is prerendered at build; one published later is rendered on its first visit and
 * then cached (tags `blog` and `blog:<slug>`, see src/lib/blog.ts). `params` is awaited at the top of the
 * page, not inside Suspense, on purpose: the whole article is in the first HTML response, and an unknown
 * slug gets a real 404 status. Both matter more here than an instant shell, because most visits to a
 * post come from search.
 *
 * One API call per page: generateMetadata and the page share the same cached `getBlogPost` result.
 */
export async function generateStaticParams() {
  return blogParams();
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getBlogPost(slug);
  if (!detail) return { robots: { index: false, follow: true } };
  return blogPostMetadata(detail, blogSeoSite);
}

export default async function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const detail = await getBlogPost(slug);
  if (!detail) notFound();

  const { post, related } = detail;
  const date = formatBlogDate(post.publishedAt);
  const minutes = readingMinutes(post);
  const { html: body, toc } = buildPostToc(sanitizeArticleHtml(post.body));

  return (
    <>
      <JsonLd data={serializeJsonLd(blogPostJsonLd(detail, blogSeoSite))} />

      <article>
        {/* Banner: date, title and category on the left, the cover on the right (stacked on phones). */}
        <div className="border-b border-forest-900/10 bg-sage-100/40">
          <Container className="grid items-center gap-8 py-8 sm:py-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-12 lg:py-12">
            <header>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] text-ink-soft">
                {date && <time dateTime={post.publishedAt}>{date}</time>}
                <span className="inline-flex items-center gap-1.5">
                  <Clock aria-hidden className="size-4 text-gold-700" strokeWidth={1.75} />
                  {minutes} min read
                </span>
              </p>
              <h1 className="mt-3 text-balance font-display text-3xl font-semibold leading-[1.15] text-forest-900 sm:text-4xl lg:text-[2.5rem]">
                {post.title}
              </h1>
              {/* WordPress's catch-all category is not a label worth showing */}
              {post.primaryCategory && post.primaryCategory.slug !== "uncategorized" && (
                <Link
                  href={`/category/${post.primaryCategory.slug}`}
                  className="mt-5 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-forest-900/40 bg-white/60 px-3.5 text-sm font-medium text-forest-900 transition-colors duration-200 hover:border-gold-700 hover:text-gold-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
                >
                  {post.primaryCategory.name}
                </Link>
              )}
            </header>

            {post.coverImage && (
              // A fixed 16:9 box reserves the space; the cover fills it edge to edge.
              <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-white/60 shadow-soft">
                <Image
                  src={post.coverImage}
                  alt={post.coverAlt ?? ""}
                  fill
                  preload
                  fetchPriority="high"
                  sizes="(min-width: 1280px) 720px, (min-width: 1024px) 58vw, 100vw"
                  unoptimized={!canOptimiseImage(post.coverImage)}
                  className="object-cover"
                />
              </div>
            )}
          </Container>
        </div>

        <Container className="max-w-5xl pt-6 sm:pt-8">
          <Breadcrumbs
            // 44px tap targets for the two links, without changing the shared component
            className="w-fit max-w-full rounded-xl border border-forest-900/15 bg-white/50 px-4 py-0.5 max-sm:pb-2.5 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_ol]:gap-y-0"
            items={[
              { name: "Home", href: "/" },
              { name: "Blog", href: "/blog" },
              { name: post.title, href: `/blog/${post.slug}` },
            ]}
          />
          {toc.length > 0 && (
            <div className="mt-5">
              <PostToc entries={toc} />
            </div>
          )}
        </Container>

        <Container className="max-w-5xl pb-11 pt-6 sm:pb-24 sm:pt-8">
          <PostBody html={body} />
        </Container>
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="border-t border-forest-900/10 py-10 sm:py-20">
          <Container>
            <h2 id="related-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
              Related articles
            </h2>
            <ul className="mt-8 grid gap-5 sm:grid-cols-2 sm:gap-6 xl:grid-cols-4">
              {related.slice(0, 4).map((r) => (
                <li key={r.slug}>
                  <PostCard post={r} headingLevel="h3" sizes="(min-width: 1280px) 282px, (min-width: 640px) 50vw, 100vw" />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      <ConsultCta />
    </>
  );
}
