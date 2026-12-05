import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import {
  breadcrumbJsonLd,
  plainProductText,
  productJsonLd,
  productMetaDescription,
  titleWithoutBrand,
  type CommerceTerms,
} from "@store/storefront-kit";
import { CATALOG_TAG, productTag } from "@store/storefront-kit/next";
import { getProductPage, type ProductPage } from "@/lib/catalog";
import { site } from "@/content/site";

const BRAND = "Keva";

export const absoluteUrl = (path: string) => `${site.url.replace(/\/+$/, "")}${path}`;

/**
 * Keva's published shipping and returns terms, for the Offer markup. Google treats a claim that
 * contradicts the policy pages as misleading, and Keva has no published store policy yet, so this stays
 * null until the client confirms the figures. While null, offers carry price and availability only.
 */
const POLICY_TERMS: CommerceTerms | null = null;

const MARKET: CommerceTerms = POLICY_TERMS ?? {
  country: "IN",
  currency: "INR",
  // Unused while POLICY_TERMS is null: the fields built from them are removed below.
  returnWindowDays: 0,
  handlingDays: { min: 0, max: 0 },
  transitDays: { min: 0, max: 0 },
};

/** Serialise for a <script type="application/ld+json">, escaping `<` so copy cannot close the tag. */
const ld = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export interface Crumb {
  name: string;
  href: string;
}

/** Home → Shop → the product's collection (if any) → the product. Shared by the visible trail and the markup. */
export function productCrumbs(page: ProductPage): Crumb[] {
  const primary = page.collections[0];
  return [
    { name: "Home", href: "/" },
    { name: "Shop", href: "/shop" },
    ...(primary ? [{ name: primary.title, href: `/collections/${primary.handle}` }] : []),
    { name: page.product.title, href: `/products/${page.product.handle}` },
  ];
}

export function breadcrumbLd(crumbs: Crumb[]): string {
  return ld(breadcrumbJsonLd(crumbs.map((c) => ({ name: c.name, url: absoluteUrl(c.href) }))));
}

/**
 * Product + BreadcrumbList JSON-LD. Cached because the kit stamps `priceValidUntil` from the current
 * date, which Cache Components only allows inside a cache scope (it would otherwise make the page dynamic).
 */
export async function productStructuredData(handle: string): Promise<{ product: string; breadcrumbs: string } | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG, productTag(handle));
  const page = await getProductPage(handle);
  if (!page) return null;
  const { product } = page;
  const url = absoluteUrl(`/products/${product.handle}`);

  const data = productJsonLd({
    url,
    name: product.title,
    description: plainProductText(product.description, 700) || product.title,
    brandName: BRAND,
    images: page.images.map((i) => i.url),
    variants: product.variants.filter((v) => v.priceAmount > 0),
    stock: page.stock,
    terms: MARKET,
    rating: page.rating,
  });
  const offers = POLICY_TERMS
    ? data.offers
    : data.offers.map((offer) => {
        const rest: Partial<typeof offer> = { ...offer };
        delete rest.shippingDetails;
        delete rest.hasMerchantReturnPolicy;
        return rest;
      });
  if (product.productType) Object.assign(data, { category: product.productType });

  return { product: ld({ ...data, offers }), breadcrumbs: breadcrumbLd(productCrumbs(page)) };
}

export function productMetadata(page: ProductPage): Metadata {
  const { product } = page;
  const title = page.seoTitle ?? titleWithoutBrand(product.title, BRAND);
  const description =
    page.seoDescription ??
    productMetaDescription(product, {
      brandName: BRAND,
      optionLabel: "Variants",
      closing: "Doctor-curated Ayurveda, delivered across India.",
    });
  const canonical = `/products/${product.handle}`;
  const images = page.images.slice(0, 4).map((i) => ({ url: i.url, alt: i.alt }));
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      title: product.title,
      description,
      url: canonical,
      siteName: site.name,
      locale: "en_IN",
      ...(images.length ? { images } : {}),
    },
    twitter: {
      card: images.length ? "summary_large_image" : "summary",
      title: product.title,
      description,
      ...(images.length ? { images: [images[0]!.url] } : {}),
    },
  };
}
