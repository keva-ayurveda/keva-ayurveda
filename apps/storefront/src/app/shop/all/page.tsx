import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Container } from "@/components/ui/container";
import { FilterChips, type Chip } from "@/components/store/catalog/filter-chips";
import { EmptyState, ProductGrid, ProductGridSkeleton } from "@/components/store/catalog/product-grid";
import { SortSelect } from "@/components/store/catalog/sort-select";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { breadcrumbLd } from "@/lib/catalog-seo";
import { browsableCollections, getShopData, productsIn, sortProducts } from "@/lib/catalog";
import { parseSort, type SortKey } from "@/lib/catalog-view";
import { STORE_ENABLED } from "@/lib/store";

/*
 * The full catalogue: every product with collection chips and sort. /shop itself is the curated landing
 * (categories, picks and shelves) and links here; old /shop?collection=… and ?sort=… links are sent here
 * by src/proxy.ts.
 */

const DESCRIPTION =
  "Every Ayurvedic medicine, herbal oil, kit and wellness essential in the Keva Ayurveda store, delivered across India.";

export const metadata: Metadata = STORE_ENABLED
  ? {
      title: "All Ayurvedic Products",
      description: DESCRIPTION,
      // Filtered and sorted views are the same list; collections have their own pages.
      alternates: { canonical: "/shop/all" },
      openGraph: { title: "All products | Keva Ayurveda Store", description: DESCRIPTION, url: "/shop/all", type: "website" },
    }
  : {};

const CRUMBS = [
  { name: "Home", href: "/" },
  { name: "Shop", href: "/shop" },
  { name: "All products", href: "/shop/all" },
];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function shopHref(collection: string | null, sort: SortKey) {
  const q = new URLSearchParams();
  if (collection) q.set("collection", collection);
  if (sort !== "featured") q.set("sort", sort);
  const s = q.toString();
  return s ? `/shop/all?${s}` : "/shop/all";
}

/** Everything that depends on the query string; streams in behind the skeleton on a direct visit. */
async function ShopResults({ searchParams }: Pick<PageProps<"/shop/all">, "searchParams">) {
  const sp = await searchParams;
  const sort = parseSort(first(sp.sort));
  const wanted = first(sp.collection)?.trim() || null;

  const data = await getShopData();
  const collections = browsableCollections(data);
  const active = wanted ? (collections.find((c) => c.handle === wanted) ?? null) : null;
  // An unknown collection lists nothing (with a way back) rather than silently showing everything.
  const products = sortProducts(active ? productsIn(data, active) : wanted ? [] : data.products, sort);

  const chips: Chip[] = [
    { label: "All", href: shopHref(null, sort), active: !wanted, count: data.products.length },
    ...collections.map((c) => ({
      label: c.title,
      href: shopHref(c.handle, sort),
      active: c.handle === wanted,
      count: c.productHandles.length,
    })),
  ];

  const unknownCollection = !!wanted && !active;

  return (
    <>
      {/* One line from tablet up: chips scroll sideways in the remaining space, count and sort stay pinned right. */}
      <div className="flex flex-col gap-3 border-b border-forest-900/10 pb-4 md:flex-row md:items-center md:gap-6">
        {collections.length > 0 && (
          <div className="min-w-0 md:flex-1">
            <FilterChips chips={chips} label="Filter by collection" />
          </div>
        )}
        <div className="flex items-center justify-between gap-4 md:shrink-0 md:justify-end">
          <p aria-live="polite" className="text-sm text-ink-soft">
            <span className="font-semibold tabular-nums text-forest-900">{products.length}</span>{" "}
            {products.length === 1 ? "product" : "products"}
            {active && <span className="sr-only"> in {active.title}</span>}
          </p>
          <SortSelect key={sort} value={sort} action="/shop/all" keep={active ? { collection: active.handle } : {}} />
        </div>
      </div>

      {active?.description && <p className="mt-6 max-w-3xl text-base leading-relaxed text-ink-soft">{active.description}</p>}

      <div className="mt-8 sm:mt-10">
        <ProductGrid
          products={products}
          label={active ? `Products in ${active.title}` : "All products"}
          empty={
            unknownCollection ? (
              <EmptyState
                title="We couldn't find that collection"
                action={
                  <Link href="/shop/all" className="inline-flex min-h-11 items-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 hover:bg-mint">
                    Show all products
                  </Link>
                }
              >
                It may have been renamed or retired. Everything we stock is still in the full catalogue.
              </EmptyState>
            ) : active ? (
              <EmptyState
                title={`${active.title} is being restocked`}
                action={
                  <Link href="/shop/all" className="inline-flex min-h-11 items-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 hover:bg-mint">
                    Browse all products
                  </Link>
                }
              >
                Nothing is on this shelf right now. Please look through the rest of the store or check back soon.
              </EmptyState>
            ) : undefined
          }
        />
      </div>
    </>
  );
}

function ResultsFallback() {
  return (
    <>
      <div aria-hidden className="flex flex-col gap-4 border-b border-forest-900/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-2">
          {[64, 96, 120, 80].map((w) => (
            <span key={w} className="h-11 animate-pulse rounded-full bg-white/70 motion-reduce:animate-none" style={{ width: w }} />
          ))}
        </div>
        <span className="h-11 w-48 animate-pulse rounded-full bg-white/70 motion-reduce:animate-none" />
      </div>
      <ProductGridSkeleton className="mt-8" />
    </>
  );
}

export default function AllProductsPage({ searchParams }: PageProps<"/shop/all">) {
  if (!STORE_ENABLED) notFound();

  return (
    <section aria-labelledby="all-title" className="pb-11 pt-6 sm:pb-24 sm:pt-10">
      <JsonLd data={breadcrumbLd(CRUMBS)} />
      <Container>
        <Link
          href="/shop"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-medium text-ink-soft transition-colors hover:text-forest-900"
        >
          <ChevronLeft aria-hidden className="size-4" />
          Back to the store
        </Link>
        <h1 id="all-title" className="mb-6 mt-2 text-3xl font-medium text-forest-950 sm:text-4xl">
          All products
        </h1>
        <Suspense fallback={<ResultsFallback />}>
          <ShopResults searchParams={searchParams} />
        </Suspense>
      </Container>
    </section>
  );
}
