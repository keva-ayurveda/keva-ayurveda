import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Leaf } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { FilterChips } from "@/components/store/catalog/filter-chips";
import { EmptyState, ProductGrid } from "@/components/store/catalog/product-grid";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { CollectionPageSkeleton } from "@/components/store/catalog/skeletons";
import { collectionParams, getCollectionPage } from "@/lib/catalog";
import { breadcrumbLd } from "@/lib/catalog-seo";
import { STORE_ENABLED } from "@/lib/store";

/*
 * Every published collection is prerendered; one added later is served the App Shell on its first
 * visit and cached from then on. `params` is read inside Suspense for instant navigations (see the
 * product page for the 404-status trade-off).
 */
export async function generateStaticParams() {
  return collectionParams();
}

export async function generateMetadata({ params }: PageProps<"/collections/[handle]">): Promise<Metadata> {
  if (!STORE_ENABLED) return {};
  const { handle } = await params;
  const page = await getCollectionPage(handle);
  if (!page) return {};
  const { collection } = page;
  const description =
    collection.seoDescription ??
    collection.description ??
    `Shop ${collection.title} at Keva Ayurveda: doctor-curated Ayurvedic products, delivered across India.`;
  const canonical = `/collections/${collection.handle}`;
  return {
    title: collection.seoTitle ?? collection.title,
    description,
    alternates: { canonical },
    openGraph: { title: collection.title, description, url: canonical, type: "website" },
  };
}

export default function CollectionPage({ params }: PageProps<"/collections/[handle]">) {
  if (!STORE_ENABLED) notFound();
  return (
    <Suspense fallback={<CollectionPageSkeleton />}>
      <CollectionContent params={params} />
    </Suspense>
  );
}

async function CollectionContent({ params }: Pick<PageProps<"/collections/[handle]">, "params">) {
  const { handle } = await params;
  const page = await getCollectionPage(handle);
  if (!page) notFound();

  const { collection, products, others } = page;
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Shop", href: "/shop" },
    { name: collection.title, href: `/collections/${collection.handle}` },
  ];
  const chips = [
    { label: "All products", href: "/shop/all", active: false },
    { label: collection.title, href: `/collections/${collection.handle}`, active: true, count: products.length },
    ...others.map((c) => ({ label: c.title, href: `/collections/${c.handle}`, active: false, count: c.productHandles.length })),
  ];

  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs)} />
      <section aria-labelledby="collection-title" className="relative isolate overflow-clip pb-8 pt-6 sm:pb-10 sm:pt-8">
        <div aria-hidden className="bg-mesh absolute inset-0 -z-10" />
        <Leaf aria-hidden className="pointer-events-none absolute -right-16 -top-6 -z-10 size-80 rotate-12 text-forest-900/[0.04]" strokeWidth={0.6} />
        <Container>
          <Breadcrumbs items={crumbs} />
          <p className="mt-8 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            Collection
          </p>
          <h1 id="collection-title" className="mt-3 max-w-3xl text-balance text-4xl font-semibold text-forest-900 sm:text-5xl lg:text-6xl">
            {collection.title}
          </h1>
          {collection.description && (
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">{collection.description}</p>
          )}
          <p className="mt-4 text-sm text-ink-soft">
            <span className="font-semibold tabular-nums text-forest-900">{products.length}</span> {products.length === 1 ? "product" : "products"}
          </p>
        </Container>
      </section>

      <Container className="pb-11 sm:pb-24">
        <div className="border-b border-forest-900/10 pb-5">
          <FilterChips chips={chips} label="Browse collections" />
        </div>
        <div className="mt-8">
          <ProductGrid
            products={products}
            label={`Products in ${collection.title}`}
            empty={
              <EmptyState
                title={`${collection.title} is being restocked`}
                action={
                  <Link href="/shop/all" className="inline-flex min-h-11 items-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 hover:bg-mint">
                    Browse all products
                  </Link>
                }
              >
                Nothing is on this shelf right now. Please look through the rest of the store or check back soon.
              </EmptyState>
            }
          />
        </div>
      </Container>
    </>
  );
}

