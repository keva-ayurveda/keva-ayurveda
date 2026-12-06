import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { sanitizeArticleHtml } from "@store/storefront-kit";
import { ConsultCta } from "@/components/blog/consult-cta";
import { PostBody } from "@/components/blog/post-body";
import { PostCard } from "@/components/blog/post-card";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { Container } from "@/components/ui/container";
import { blogParams, blogSeoSite, canOptimiseImage, formatBlogDate, getBlogPost } from "@/lib/blog";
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
  const body = sanitizeArticleHtml(post.body);

  return (
    <>
      <JsonLd data={serializeJsonLd(blogPostJsonLd(detail, blogSeoSite))} />

      <article>
        <Container className="max-w-3xl pt-8 sm:pt-12">
          <Breadcrumbs
            // 44px tap targets for the two links, without changing the shared component
            className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
            items={[
              { name: "Home", href: "/" },
              { name: "Blog", href: "/blog" },
              { name: post.title, href: `/blog/${post.slug}` },
            ]}
          />
          {/* No category label: WordPress shows none (Keva decision, 6 Dec; revisit in the blog redesign). */}
          <header className="mt-6 sm:mt-8">
            <h1 className="text-balance font-display text-3xl font-semibold leading-[1.12] text-forest-900 sm:text-4xl lg:text-5xl">
              {post.title}
            </h1>
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-ink-soft">
              {date && (
                <span>
                  Published <time dateTime={post.publishedAt}>{date}</time>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock aria-hidden className="size-4" strokeWidth={1.75} />
                {minutes} min read
              </span>
            </p>
          </header>
        </Container>

        {post.coverImage && (
          <Container className="mt-8 max-w-4xl sm:mt-10">
            {/* A fixed 16:9 box reserves the space; `contain` shows the whole cover (many carry text). */}
            <div className="relative aspect-[16/9] overflow-hidden rounded-3xl bg-sage-100 shadow-soft">
              <Image
                src={post.coverImage}
                alt={post.coverAlt ?? ""}
                fill
                preload
                fetchPriority="high"
                sizes="(min-width: 1024px) 816px, (min-width: 896px) 848px, 100vw"
                unoptimized={!canOptimiseImage(post.coverImage)}
                className="object-contain"
              />
            </div>
          </Container>
        )}

        <Container className="max-w-3xl pb-16 pt-8 sm:pb-24 sm:pt-12">
          <PostBody html={body} />
        </Container>
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="border-t border-forest-900/10 py-14 sm:py-20">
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
