import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { sanitizeHtml } from "@store/storefront-kit";
import { formatIngredients } from "@/lib/ingredients";
import { Container } from "@/components/ui/container";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { BuyBox, type BuyVariant } from "@/components/store/catalog/buy-box";
import { ProductGallery } from "@/components/store/catalog/product-gallery";
import { ProductGrid } from "@/components/store/catalog/product-grid";
import { JsonLd, RxNote, TrustList } from "@/components/store/catalog/product-notes";
import { WishlistButton } from "@/components/store/wishlist/wishlist-button";
import { ProductPageSkeleton } from "@/components/store/catalog/skeletons";
import { getProductPage, getRelatedProducts, productParams } from "@/lib/catalog";
import { productCrumbs, productMetadata, productStructuredData } from "@/lib/catalog-seo";
import { STORE_ENABLED } from "@/lib/store";
import { TrackProductView } from "@/components/analytics/track-views";

/*
 * Every active product is prerendered at build; one published later is served the App Shell (the
 * skeleton) on its first visit, then cached. `params` is read inside Suspense so navigations into a
 * product are instant (Next's instant-navigation rule, as on the clinic's own dynamic pages). The cost:
 * an unknown handle renders the not-found page with `noindex` but a 200 status, since streaming has begun.
 */
export async function generateStaticParams() {
  return productParams();
}

export async function generateMetadata({ params }: PageProps<"/products/[handle]">): Promise<Metadata> {
  if (!STORE_ENABLED) return {};
  const { handle } = await params;
  const page = await getProductPage(handle);
  if (!page) return { robots: { index: false, follow: true } };
  return productMetadata(page);
}

/** Admin-authored HTML, sanitised by the kit (allowlisted tags, http/https/mailto/tel links only). */
const DESCRIPTION_STYLES = [
  "text-base leading-relaxed text-ink-soft",
  "[&_p]:my-3 [&_strong]:font-semibold [&_strong]:text-forest-900 [&_b]:font-semibold [&_b]:text-forest-900",
  "[&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:text-forest-900 [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-lg [&_h3]:text-forest-900",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_li]:marker:text-gold-500",
  "[&_a]:font-medium [&_a]:text-gold-700 [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-forest-900",
  "[&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-sage [&_blockquote]:pl-4 [&_blockquote]:italic",
  "[&_img]:my-4 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-2xl [&_hr]:my-6 [&_hr]:border-forest-900/10",
  "[&>*:first-child]:mt-0",
].join(" ");

export default function ProductPage({ params }: PageProps<"/products/[handle]">) {
  if (!STORE_ENABLED) notFound();
  return (
    <Suspense fallback={<ProductPageSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: Pick<PageProps<"/products/[handle]">, "params">) {
  const { handle } = await params;
  const page = await getProductPage(handle);
  if (!page) notFound();

  const { product, rating } = page;
  const [structured, related] = await Promise.all([
    productStructuredData(handle),
    getRelatedProducts(handle, page.collections.map((c) => c.handle)),
  ]);
  const crumbs = productCrumbs(page);
  const description = product.description ? formatIngredients(sanitizeHtml(product.description).trim()) : "";
  const variants: BuyVariant[] = product.variants
    .filter((v) => v.priceAmount > 0)
    .map(({ id, priceAmount, compareAtAmount, option1, option2, option3 }) => ({
      id,
      priceAmount,
      compareAtAmount,
      option1,
      option2,
      option3,
    }));

  return (
    <>
      {structured && <JsonLd data={structured.product} />}
      {structured && <JsonLd data={structured.breadcrumbs} />}
      <TrackProductView
        item={{ id: product.id, handle, title: product.title, priceAmount: variants[0]?.priceAmount ?? 0 }}
      />

      <section aria-labelledby="product-title" className="pb-10 sm:pb-14 pt-6 sm:pt-8 lg:pb-20">
        <Container>
          <Breadcrumbs items={crumbs} />

          <div className="mt-6 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 xl:gap-20">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <ProductGallery images={page.images} title={product.title} />
            </div>

            <div className="flex flex-col gap-7">
              <header>
                <div className="flex flex-wrap items-center gap-2">
                  {product.productType && (
                    <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{product.productType}</p>
                  )}
                  {product.onSale && (
                    <span className="rounded-full bg-gold-700 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white">
                      Sale
                    </span>
                  )}
                </div>
                <h1 id="product-title" className="mt-3 text-balance text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl lg:text-5xl">
                  {product.title}
                </h1>
                {rating.count > 0 && (
                  <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-soft">
                    <Star aria-hidden className="size-4 fill-gold-500 text-gold-500" />
                    <span className="font-semibold text-forest-900">{rating.average.toFixed(1)}</span>
                    <span className="sr-only">out of 5,</span>
                    <span>
                      ({rating.count} {rating.count === 1 ? "review" : "reviews"})
                    </span>
                  </p>
                )}
              </header>

              {page.rxRequired && <RxNote />}

              <BuyBox title={product.title} variants={variants} initialStock={page.stock} />

              <WishlistButton variant="full" productId={product.id} title={product.title} className="-mt-2" />

              <TrustList />

              {description && (
                <section aria-labelledby="about-title" className="border-t border-forest-900/10 pt-7">
                  <h2 id="about-title" className="text-2xl font-semibold text-forest-900">
                    About this product
                  </h2>
                  <div className={`mt-4 ${DESCRIPTION_STYLES}`} dangerouslySetInnerHTML={{ __html: description }} />
                </section>
              )}
            </div>
          </div>
        </Container>
      </section>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="border-t border-forest-900/10 bg-white/40 py-10 sm:py-14 lg:py-20">
          <Container>
            <h2 id="related-title" className="text-3xl font-semibold text-forest-900 sm:text-4xl">
              You may also like
            </h2>
            <ProductGrid products={related} label="Related products" className="mt-8" />
          </Container>
        </section>
      )}
    </>
  );
}
