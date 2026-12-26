import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Image from "next/image";
import { ArrowRight, BadgeCheck, FlaskConical, MessageCircle, Phone, ReceiptIndianRupee, Stethoscope, Truck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { WhatsAppIcon } from "@/components/layout/whatsapp-fab";
import { cn } from "@/lib/cn";
import { ProductShelf } from "@/components/store/catalog/product-shelf";
import { CategoryCards } from "@/components/store/catalog/category-cards";
import { CategoryReveal } from "@/components/store/catalog/category-reveal";
import { getShopData, productsInHandle, productsTagged, shopCategories, shopPicks } from "@/lib/catalog";
import { PRICES_INCLUDE_TAX } from "@/lib/catalog-view";
import { STORE_ENABLED } from "@/lib/store";
import { bookingHref, site, tel, whatsappHref } from "@/content/site";
import { SHELVES_BEFORE_HELP, sampleShelf, shopShelves } from "@/content/shop";

const DESCRIPTION =
  "Shop doctor-curated Ayurvedic medicines, herbal oils, skin and hair care and wellness essentials from Keva Ayurveda, delivered across India.";

export const metadata: Metadata = STORE_ENABLED
  ? {
      title: "Shop Ayurvedic Medicines & Wellness Essentials",
      description: DESCRIPTION,
      // Filtered and sorted views are the same catalogue; collections have their own pages.
      alternates: { canonical: "/shop" },
      openGraph: { title: "Keva Ayurveda Store: Shop Authentic Ayurveda", description: DESCRIPTION, url: "/shop", type: "website" },
    }
  : {};

/** Category cards shown before "View all": two rows of four on desktop, so the products stay near the top. */
const CATEGORIES_SHOWN = 8;

/**
 * "Shop by category": every category, cached with the catalogue so it is part of the prerendered page.
 * Hidden when there are none.
 */
async function ShopCategories() {
  const categories = shopCategories(await getShopData());
  if (!categories.length) return null;
  return (
    <section aria-labelledby="categories-title" className="pt-9 sm:pt-16">
      <Container>
        <CategoryReveal title="Shop by category" titleId="categories-title" total={categories.length} initial={CATEGORIES_SHOWN}>
          <CategoryCards categories={categories} collapseAfter={CATEGORIES_SHOWN} mobileCollapseAfter={4} />
        </CategoryReveal>
      </Container>
    </section>
  );
}

/**
 * Sample products for testing orders (content/shop.ts), right under the categories so they are the first
 * products on the page. The dashed outline marks the row as temporary; it renders nothing once no product
 * carries the tag. Phones scroll it edge to edge like the other shelves, so the outline starts at laptop width.
 */
async function ShopSamples() {
  const products = productsTagged(await getShopData(), sampleShelf.tag);
  if (!products.length) return null;
  return (
    <div className="pt-10 sm:pt-20">
      <Container>
        <div className="lg:rounded-[1.75rem] lg:border lg:border-dashed lg:border-forest-900/25 lg:px-10 lg:py-10">
          <ProductShelf
            id="samples-title"
            title={sampleShelf.title}
            blurb={sampleShelf.blurb}
            eyebrow={
              <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-sm font-medium text-gold-700">
                <FlaskConical aria-hidden className="size-4" strokeWidth={1.8} />
                {sampleShelf.note}
              </p>
            }
            products={products.slice(0, 10)}
          />
        </div>
      </Container>
    </div>
  );
}

/** The message already typed when the band's button opens WhatsApp. */
const SHOP_HELP_MESSAGE = "Hello, I would like a doctor's help choosing the right medicine from the Keva Ayurveda shop.";

/** "Ask a doctor" band, placed between the shelves. */
function HelpBand() {
  return (
    <section aria-labelledby="shop-help-title">
      <div className="flex flex-col gap-6 rounded-[1.75rem] bg-sage-100/60 px-6 py-8 sm:px-10 sm:py-10 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <h2 id="shop-help-title" className="text-2xl font-medium text-forest-950 sm:text-3xl">
            Not sure which medicine is right for you?
          </h2>
          <p className="mt-3 leading-relaxed text-ink-soft">
            Our doctors can look at your symptoms and suggest what to take, how much and for how long.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
          {/* data-chat: the booking popup takes over every other link to the WhatsApp address */}
          <a
            href={whatsappHref(SHOP_HELP_MESSAGE)}
            target="_blank"
            rel="noopener noreferrer"
            data-chat
            data-analytics-placement="shop-help"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-forest-900 px-7 text-sm font-semibold text-ivory transition-colors duration-300 hover:bg-forest-800"
          >
            <WhatsAppIcon className="size-4" />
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
    </section>
  );
}

/**
 * Below the categories: the picks row, the category shelves (content/shop.ts) with the doctor band between
 * them, and a closing link to the full catalogue. Cached with the catalogue, so it is part of the static page.
 */
async function ShopShelves() {
  const data = await getShopData();
  const picks = shopPicks(data);
  const shelves = shopShelves
    .map((s) => ({ ...s, products: productsInHandle(data, s.handle) }))
    .filter((s) => s.products.length >= 2);
  const before = shelves.slice(0, SHELVES_BEFORE_HELP);
  const after = shelves.slice(SHELVES_BEFORE_HELP);
  const total = data.products.length;

  const shelf = (s: (typeof shelves)[number]) => (
    <ProductShelf
      key={s.handle}
      id={`shelf-${s.handle}`}
      title={s.title}
      blurb={s.blurb}
      products={s.products.slice(0, 10)}
      viewAll={{ href: `/collections/${s.handle}`, label: `View all ${s.products.length}` }}
    />
  );

  return (
    <Container className="flex flex-col gap-10 pb-11 pt-10 sm:gap-20 sm:pb-24 sm:pt-20">
      {/* picks: the panel only from laptop width, where the row is a grid; phones scroll it edge to edge like the other shelves */}
      {picks.products.length > 0 && (
        <div className="lg:rounded-[1.75rem] lg:bg-white/70 lg:px-10 lg:py-10 lg:ring-1 lg:ring-forest-900/[0.06]">
          <ProductShelf
            id="picks-title"
            title={picks.curated ? "Doctor's picks" : "Something from every shelf"}
            blurb={
              picks.curated
                ? "Medicines and essentials picked by our doctors."
                : "One product from each category, to show you the range."
            }
            eyebrow={
              picks.curated ? (
                <p className="mb-2 flex items-center gap-2 text-sm font-medium text-gold-700">
                  <Stethoscope aria-hidden className="size-4" strokeWidth={1.8} />
                  Chosen by Keva Ayurveda’s doctors
                </p>
              ) : undefined
            }
            products={picks.products}
            viewAll={{ href: "/shop/all", label: "Shop all products" }}
          />
        </div>
      )}

      {before.map(shelf)}
      <HelpBand />
      {after.map(shelf)}

      {total > 0 && (
        <section
          aria-labelledby="browse-all-title"
          className="relative isolate flex flex-col gap-6 overflow-hidden rounded-[1.75rem] bg-forest-950 px-6 py-8 text-ivory sm:px-10 sm:py-12 lg:flex-row lg:items-center lg:justify-between"
        >
          <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(36rem_20rem_at_100%_0%,rgb(147_218_151/0.16),transparent_70%)]" />
          <div className="max-w-xl">
            <h2 id="browse-all-title" className="text-2xl font-medium sm:text-3xl">
              Looking for something specific?
            </h2>
            <p className="mt-3 leading-relaxed text-ivory/75">
              See every product in one place, filter by category and sort by price.
            </p>
          </div>
          <Link
            href="/shop/all"
            className="group inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2 self-start rounded-full bg-sage px-7 text-sm font-semibold text-forest-950 transition-colors duration-300 hover:bg-sage-100 lg:self-auto"
          >
            View all products
            <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        </section>
      )}
    </Container>
  );
}

export default function ShopPage() {
  if (!STORE_ENABLED) notFound();

  return (
    <>
      <section aria-labelledby="shop-title" className="pt-4 sm:pt-6 lg:pt-8">
        <Container>
          <div className="relative isolate grid overflow-hidden rounded-[1.75rem] bg-forest-950 text-ivory lg:min-h-[30rem] lg:grid-cols-12 lg:rounded-[2.25rem]">
            {/* The photo: on top on phones; on desktop it fills the right ~60% behind the copy, so the fade into the
                panel runs long and eased (many stops) instead of ending in a visible edge mid-hero. */}
            <div className="load-zoom relative aspect-[16/10] sm:aspect-[2/1] lg:absolute lg:inset-y-0 lg:right-0 lg:-z-10 lg:aspect-auto lg:w-[62%]">
              <Image
                src="/images/store/spice-tray.jpg"
                alt="Whole spices in carved wooden bowls: cardamom, cloves, star anise, cumin and cinnamon"
                fill
                priority
                sizes="(min-width: 1280px) 40rem, (min-width: 1024px) 50vw, 100vw"
                className="object-cover object-[30%_55%]"
              />
              <div
                aria-hidden
                className={cn(
                  "absolute inset-0",
                  "bg-[linear-gradient(to_top,rgb(13_31_23)_0%,rgb(13_31_23/0.9)_12%,rgb(13_31_23/0.62)_26%,rgb(13_31_23/0.32)_42%,rgb(13_31_23/0.12)_58%,rgb(13_31_23/0.03)_72%,transparent_85%)]",
                  "lg:bg-[linear-gradient(to_right,rgb(13_31_23)_0%,rgb(13_31_23/0.97)_10%,rgb(13_31_23/0.9)_20%,rgb(13_31_23/0.79)_30%,rgb(13_31_23/0.64)_40%,rgb(13_31_23/0.48)_50%,rgb(13_31_23/0.33)_60%,rgb(13_31_23/0.2)_70%,rgb(13_31_23/0.1)_80%,rgb(13_31_23/0.03)_90%,transparent_100%)]",
                )}
              />
            </div>

            <div className="relative flex flex-col justify-center px-6 pb-8 pt-2 sm:px-10 sm:pb-12 lg:col-span-6 lg:py-16 lg:pl-14 lg:pr-4 xl:pl-16">
              <p className="load-rise text-sm font-medium text-sage">The Keva Ayurveda pharmacy</p>
              <h1
                id="shop-title"
                className="load-rise load-d1 mt-3 max-w-xl text-balance text-[2.1rem] font-medium leading-[1.08] sm:leading-[1.05] text-ivory sm:text-5xl lg:text-[3.6rem]"
              >
                Authentic Ayurveda, chosen by our doctors
              </h1>
              <p className="load-rise load-d2 mt-5 max-w-md text-base leading-relaxed text-ivory/80 sm:text-lg">
                Classical medicines, herbal oils and everyday wellness essentials, with the same Authentic, Affordable
                &amp; Accessible promise as our clinics.
              </p>
              <div className="load-rise load-d3 mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/shop/all"
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold text-forest-950 transition-colors duration-300 hover:bg-sage-100"
                >
                  Shop all products
                </Link>
                <Link
                  href={`${bookingHref}?from=shop`}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-ivory/25 px-6 text-sm font-semibold text-ivory transition-colors duration-300 hover:border-ivory/60 hover:bg-ivory/5"
                >
                  <MessageCircle aria-hidden className="size-4" strokeWidth={1.8} />
                  Ask a doctor first
                </Link>
              </div>
              <ul className="load-rise load-d4 mt-7 sm:mt-10 flex max-w-xl flex-wrap gap-x-7 gap-y-3 border-t border-ivory/10 pt-6 text-sm text-ivory/80">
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

      <ShopSamples />

      <ShopShelves />
    </>
  );
}
