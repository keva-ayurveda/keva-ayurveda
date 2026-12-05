/**
 * Commercial terms for schema.org structured data, driven by config so each client states its own.
 * Google drops price/availability rich results when an Offer omits shipping and return terms, and a
 * claim that contradicts the policy page is a manual-action risk, so values must match the store's
 * published policies.
 */
export interface CommerceTerms {
  country: string; // ISO 3166-1 alpha-2, e.g. "IN"
  currency: string; // ISO 4217, e.g. "INR"
  returnWindowDays: number;
  /** Reverse-pickup fee deducted from refunds, in major units. 0 or omitted = free returns. */
  returnShippingFee?: number;
  handlingDays: { min: number; max: number };
  transitDays: { min: number; max: number };
  /** Flat shipping rate in major units. 0 = free delivery (stated explicitly, which earns the annotation). */
  shippingRate?: number;
}

const quantity = (r: { min: number; max: number }) => ({
  '@type': 'QuantitativeValue',
  minValue: r.min,
  maxValue: r.max,
  unitCode: 'DAY',
});

export function shippingDetails(t: CommerceTerms) {
  return {
    '@type': 'OfferShippingDetails',
    shippingRate: { '@type': 'MonetaryAmount', value: String(t.shippingRate ?? 0), currency: t.currency },
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: t.country },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: quantity(t.handlingDays),
      transitTime: quantity(t.transitDays),
    },
  };
}

export function returnPolicy(t: CommerceTerms) {
  const fee = t.returnShippingFee ?? 0;
  return {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: t.country,
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: t.returnWindowDays,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: fee > 0 ? 'https://schema.org/ReturnShippingFees' : 'https://schema.org/FreeReturn',
    ...(fee > 0
      ? { returnShippingFeesAmount: { '@type': 'MonetaryAmount', value: String(fee), currency: t.currency } }
      : {}),
  };
}

/** Google warns on a missing priceValidUntil and drops a past one; roll a year forward from render. */
export function priceValidUntil(from: Date = new Date()): string {
  const d = new Date(from);
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export interface ProductJsonLdInput {
  url: string;
  name: string;
  description: string;
  brandName: string;
  images: string[];
  variants: { id: string; sku: string | null; priceAmount: number; option1?: string | null; option2?: string | null }[];
  /** variantId → buyable; null = unknown (treated as in stock). */
  stock: Record<string, boolean> | null;
  terms: CommerceTerms;
  rating?: { average: number; count: number };
}

/** schema.org Product with one Offer per variant. */
export function productJsonLd(p: ProductJsonLdInput) {
  const offers = p.variants.map((v) => ({
    '@type': 'Offer',
    url: p.url,
    sku: v.sku ?? v.id,
    price: (v.priceAmount / 100).toFixed(2),
    priceCurrency: p.terms.currency,
    priceValidUntil: priceValidUntil(),
    itemCondition: 'https://schema.org/NewCondition',
    availability:
      (p.stock ? p.stock[v.id] === true : true) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    shippingDetails: shippingDetails(p.terms),
    hasMerchantReturnPolicy: returnPolicy(p.terms),
  }));
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description,
    image: p.images,
    brand: { '@type': 'Brand', name: p.brandName },
    offers,
    ...(p.rating && p.rating.count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: p.rating.average,
            reviewCount: p.rating.count,
          },
        }
      : {}),
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  };
}

export function organizationJsonLd(o: { name: string; url: string; logo?: string; sameAs?: string[] }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: o.name,
    url: o.url,
    ...(o.logo ? { logo: o.logo } : {}),
    ...(o.sameAs?.length ? { sameAs: o.sameAs } : {}),
  };
}
