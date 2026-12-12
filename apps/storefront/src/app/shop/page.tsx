import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Image from "next/image";
import { BadgeCheck, MessageCircle, Phone, ReceiptIndianRupee, Truck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { FilterChips, type Chip } from "@/components/store/catalog/filter-chips";
import { EmptyState, ProductGrid, ProductGridSkeleton } from "@/components/store/catalog/product-grid";
import { SortSelect } from "@/components/store/catalog/sort-select";
import { CategoryCards } from "@/components/store/catalog/category-cards";
import { browsableCollections, getShopData, productsIn, shopCategories, sortProducts } from "@/lib/catalog";
import { PRICES_INCLUDE_TAX, parseSort, type SortKey } from "@/lib/catalog-view";
import { STORE_ENABLED } from "@/lib/store";
import { ctaHref, site, tel } from "@/content/site";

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
      <div className="flex flex-col gap-4 border-b border-forest-900/10 pb-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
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

      <div className="mt-8 sm:mt-10">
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

/** "Shop by category": cached with the catalogue, so it is part of the prerendered page. Hidden when there are none. */
async function ShopCategories() {
  const categories = shopCategories(await getShopData());
  if (!categories.length) return null;
  return (
    <section aria-labelledby="categories-title" className="pt-12 sm:pt-16">
      <Container>
        <h2 id="categories-title" className="mb-5 text-2xl font-medium text-forest-950 sm:mb-6 sm:text-3xl">
          Shop by category
        </h2>
        <CategoryCards categories={categories} />
      </Container>
    </section>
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
      <section aria-labelledby="shop-title" className="pt-4 sm:pt-6 lg:pt-8">
        <Container>
          <div className="relative isolate grid overflow-hidden rounded-[1.75rem] bg-forest-950 text-ivory lg:min-h-[30rem] lg:grid-cols-12 lg:rounded-[2.25rem]">
            {/* The photo: on top on phones, the right half on desktop, fading into the panel. */}
            <div className="load-zoom relative aspect-[16/10] sm:aspect-[2/1] lg:order-2 lg:col-span-6 lg:aspect-auto">
              <Image
                src="/images/store/spice-tray.jpg"
                alt="Whole spices in carved wooden bowls: cardamom, cloves, star anise, cumin and cinnamon"
                fill
                priority
                sizes="(min-width: 1280px) 40rem, (min-width: 1024px) 50vw, 100vw"
                className="object-cover object-[30%_55%]"
              />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-forest-950 via-forest-950/10 to-transparent lg:bg-gradient-to-r lg:from-forest-950 lg:via-forest-950/25 lg:to-transparent" />
            </div>

            <div className="relative flex flex-col justify-center px-6 pb-8 pt-2 sm:px-10 sm:pb-12 lg:order-1 lg:col-span-6 lg:py-16 lg:pl-14 lg:pr-4 xl:pl-16">
              <p className="load-rise text-sm font-medium text-sage">The Keva pharmacy</p>
              <h1
                id="shop-title"
                className="load-rise load-d1 mt-3 max-w-xl text-balance text-[2.5rem] font-medium leading-[1.02] text-ivory sm:text-5xl lg:text-[3.6rem]"
              >
                Authentic Ayurveda, chosen by our doctors
              </h1>
              <p className="load-rise load-d2 mt-5 max-w-md text-base leading-relaxed text-ivory/80 sm:text-lg">
                Classical medicines, herbal oils and everyday wellness essentials, with the same Authentic, Affordable
                &amp; Accessible promise as our clinics.
              </p>
              <div className="load-rise load-d3 mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="#products"
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold text-forest-950 transition-colors duration-300 hover:bg-sage-100"
                >
                  Shop all products
                </Link>
                <a
                  href={ctaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-ivory/25 px-6 text-sm font-semibold text-ivory transition-colors duration-300 hover:border-ivory/60 hover:bg-ivory/5"
                >
                  <MessageCircle aria-hidden className="size-4" strokeWidth={1.8} />
                  Ask a doctor first
                </a>
              </div>
              <ul className="load-rise load-d4 mt-10 flex max-w-xl flex-wrap gap-x-7 gap-y-3 border-t border-ivory/10 pt-6 text-sm text-ivory/80">
                <li className="flex items-center gap-2.5">
                  <BadgeCheck aria-hidden className="size-4.5 shrink-0 text-sage" strokeWidth={1.8} />
                  Doctor-curated
                </li>
                <li className="flex items-center gap-2.5">
                  <Truck aria-hidden className="size-4.5 shrink-0 text-sage" strokeWidth={1.8} />
                  Delivered across India
                </li>
                <li className="flex items-center gap-2.5">
                  <ReceiptIndianRupee aria-hidden className="size-4.5 shrink-0 text-sage" strokeWidth={1.8} />
                  {PRICES_INCLUDE_TAX ? "Prices include GST" : "GST added at checkout"}
                </li>
              </ul>
            </div>
          </div>
        </Container>
      </section>

      <ShopCategories />

      <section id="products" aria-labelledby="products-title" className="scroll-mt-28 pb-16 pt-12 sm:pb-24 sm:pt-16">
        <Container>
          <h2 id="products-title" className="mb-5 text-2xl font-medium text-forest-950 sm:text-3xl">
            All products
          </h2>
          <Suspense fallback={<ResultsFallback />}>
            <ShopResults searchParams={searchParams} />
          </Suspense>
        </Container>
      </section>

      <section aria-labelledby="shop-help-title" className="pb-16 sm:pb-24">
        <Container>
          <div className="flex flex-col gap-6 rounded-[1.75rem] bg-white/70 px-6 py-8 ring-1 ring-forest-900/[0.06] sm:px-10 sm:py-10 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 id="shop-help-title" className="text-2xl font-medium text-forest-950 sm:text-3xl">
                Not sure which medicine is right for you?
              </h2>
              <p className="mt-3 leading-relaxed text-ink-soft">
                Our doctors can look at your symptoms and suggest what to take, how much and for how long.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              <a
                href={ctaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-forest-900 px-7 text-sm font-semibold text-ivory transition-colors duration-300 hover:bg-forest-800"
              >
                <MessageCircle aria-hidden className="size-4" strokeWidth={1.8} />
                Chat with a doctor
              </a>
              <a
                href={tel(site.phone.consult)}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-forest-900/20 px-6 text-sm font-semibold text-forest-900 transition-colors duration-300 hover:border-forest-900/40 hover:bg-white"
              >
                <Phone aria-hidden className="size-4" strokeWidth={1.8} />
                Call {site.phone.consult}
              </a>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
