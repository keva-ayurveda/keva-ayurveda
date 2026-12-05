import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BadgeCheck, Leaf, Truck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { FilterChips, type Chip } from "@/components/store/catalog/filter-chips";
import { EmptyState, ProductGrid, ProductGridSkeleton } from "@/components/store/catalog/product-grid";
import { SortSelect } from "@/components/store/catalog/sort-select";
import { browsableCollections, getShopData, productsIn, sortProducts } from "@/lib/catalog";
import { PRICES_INCLUDE_TAX, parseSort, type SortKey } from "@/lib/catalog-view";
import { STORE_ENABLED } from "@/lib/store";

const DESCRIPTION =
  "Shop doctor-curated Ayurvedic medicines, herbal oils, skin and hair care and wellness essentials from Keva Ayurveda, delivered across India.";

export const metadata: Metadata = STORE_ENABLED
  ? {
      title: "Shop Ayurvedic Medicines & Wellness Essentials",
      description: DESCRIPTION,
      // Filtered and sorted views are the same catalogue; collections have their own pages.
      alternates: { canonical: "/shop" },
      openGraph: { title: "Keva Store: Shop Authentic Ayurveda", description: DESCRIPTION, url: "/shop", type: "website" },
    }
  : {};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function shopHref(collection: string | null, sort: SortKey) {
  const q = new URLSearchParams();
  if (collection) q.set("collection", collection);
  if (sort !== "featured") q.set("sort", sort);
  const s = q.toString();
  return s ? `/shop?${s}` : "/shop";
}

/** Everything that depends on the query string; streams in behind the skeleton on a direct visit. */
async function ShopResults({ searchParams }: Pick<PageProps<"/shop">, "searchParams">) {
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
      <div className="flex flex-col gap-4 border-b border-forest-900/10 pb-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        {collections.length > 0 && <FilterChips chips={chips} label="Filter by collection" />}
        <div className="flex items-center justify-between gap-4 lg:shrink-0 lg:justify-end">
          <p aria-live="polite" className="text-sm text-ink-soft">
            <span className="font-semibold tabular-nums text-forest-900">{products.length}</span>{" "}
            {products.length === 1 ? "product" : "products"}
            {active && <span className="sr-only"> in {active.title}</span>}
          </p>
          <SortSelect key={sort} value={sort} action="/shop" keep={active ? { collection: active.handle } : {}} />
        </div>
      </div>

      {active?.description && <p className="mt-6 max-w-3xl text-base leading-relaxed text-ink-soft">{active.description}</p>}

      <div className="mt-8">
        <ProductGrid
          products={products}
          label={active ? `Products in ${active.title}` : "All products"}
          empty={
            unknownCollection ? (
              <EmptyState
                title="We couldn't find that collection"
                action={
                  <Link href="/shop" className="inline-flex min-h-11 items-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 hover:bg-mint">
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
                  <Link href="/shop" className="inline-flex min-h-11 items-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 hover:bg-mint">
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

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  if (!STORE_ENABLED) notFound();

  return (
    <>
      <section aria-labelledby="shop-title" className="relative isolate overflow-clip pb-8 pt-10 sm:pb-10 sm:pt-14 lg:pt-16">
        <div aria-hidden className="bg-mesh absolute inset-0 -z-10" />
        <Leaf aria-hidden className="pointer-events-none absolute -right-16 -top-10 -z-10 size-80 rotate-12 text-forest-900/[0.04]" strokeWidth={0.6} />
        <Container>
          <p className="inline-flex items-center gap-2 rounded-full border border-forest-900/10 bg-white/70 py-1.5 pl-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.22em] text-forest-900 backdrop-blur">
            <span aria-hidden className="size-2 rounded-full bg-gold-500" />
            Keva Store
          </p>
          <h1 id="shop-title" className="mt-5 max-w-3xl text-balance text-4xl font-semibold text-forest-900 sm:text-5xl lg:text-6xl">
            Authentic Ayurveda, chosen by our doctors
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">
            Classical medicines, herbal oils and everyday wellness essentials from the Keva pharmacy, with the same
            Authentic, Affordable &amp; Accessible promise as our clinics.
          </p>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-sm font-medium text-forest-900">
            <li className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-full bg-sage text-forest-950">
                <BadgeCheck aria-hidden className="size-4" strokeWidth={1.8} />
              </span>
              Authentic, doctor-curated
            </li>
            <li className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-full bg-sage text-forest-950">
                <Truck aria-hidden className="size-4" strokeWidth={1.8} />
              </span>
              Delivered across India
            </li>
            <li className="flex items-center gap-2 text-ink-soft">{PRICES_INCLUDE_TAX ? "All prices include GST" : "GST is added at checkout"}</li>
          </ul>
        </Container>
      </section>

      <Container className="pb-16 sm:pb-24">
        <Suspense fallback={<ResultsFallback />}>
          <ShopResults searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}
