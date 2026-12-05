/** Shapes returned by the commerce engine API (mirror apps/api serializers). */

export type PaymentMethod = 'prepaid' | 'cod';

export interface Totals {
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  codAmount: number;
  appliedDiscounts: { id: string; title: string; code: string | null; amount: number }[];
  freeShipping: boolean;
  /** Per line, in cart order: the GST rate applied, its share of the discount and shipping, and its tax. */
  lineTaxes?: {
    taxRateBps: number;
    discountAmount: number;
    shippingAmount: number;
    taxableAmount: number;
    taxAmount: number;
  }[];
  config: {
    gstRateBps: number;
    /** Prices include GST (taxAmount is inside totalAmount); false means GST was added on top. */
    taxInclusive?: boolean;
    codEnabled: boolean;
    codMinAmount: number;
    codMaxAmount: number;
    codAdvanceAmount: number;
    shippingBaseAmount: number;
    freeShippingOnPrepaid: boolean;
  };
}

export interface CartLine {
  id: string;
  variantId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string | null;
  sku: string | null;
  unitPriceAmount: number;
  compareAtAmount: number | null;
  quantity: number;
  lineTotal: number;
  imagePath: string | null;
  available: number;
  inStock: boolean;
  /** Prescription-only item. Checkout asks for a prescription only when the store's gate is on. */
  rxRequired?: boolean;
}

export interface Cart {
  id: string;
  token?: string;
  itemCount: number;
  lines: CartLine[];
  totals: Totals;
  discountCode: string | null;
  discountError?: string | null;
}

export interface CheckoutResult {
  orderId: string;
  orderNumber: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  codAmount: number;
  email: string | null;
  phone: string | null;
  razorpay?: { keyId: string | null; orderId: string | null; amount: number; currency: string };
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  placedAt: string | null;
}

export interface OrderEvent {
  type: string;
  message: string | null;
  createdAt: string;
}

export interface TrackingResult {
  orderNumber: string;
  status: string;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  placedAt: string | null;
  createdAt: string;
  totalAmount: number;
  codAmount: number;
  items: {
    productTitle: string;
    variantTitle: string | null;
    quantity: number;
    totalAmount: number;
    imageUrl: string | null;
  }[];
  fulfillment: {
    carrier: string | null;
    trackingNumber: string | null;
    trackingUrl: string | null;
    shippedAt: string | null;
    deliveredAt: string | null;
  } | null;
  events: OrderEvent[];
}

export interface CmsPage {
  id: string;
  slug: string;
  title: string;
  body: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  status: 'draft' | 'published';
  updatedAt: string | null;
}

/** A journal article: shares the `pages` table with {@link CmsPage} but has its own endpoints. */
export interface Article extends CmsPage {
  excerpt: string | null;
  coverImage: string | null;
  publishedAt: string | null;
}

export interface ArticleSummary {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

// ---- catalogue ----

export interface CatalogProduct {
  /** products.id (uuid). */
  id: string | null;
  handle: string;
  title: string;
  /** Lowest active variant price, in paise. */
  priceAmount: number;
  /** MRP shown struck through. Present on nearly every product, so it does NOT imply a promotion. */
  compareAtAmount: number | null;
  /** True only while the product sits in the merchandised sale collection. */
  onSale?: boolean;
  imagePath: string | null;
  /** Mean of approved reviews, one decimal. 0 when none. */
  ratingAverage?: number;
  ratingCount?: number;
  /** products.updated_at, for sitemap `lastModified`. */
  updatedAt?: string | null;
}

export interface ProductVariant {
  id: string;
  sku: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  position: number;
}

export interface ProductDetail {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  productType: string | null;
  tags: string[];
  onSale: boolean;
  variants: ProductVariant[];
  /** `color` matches a variant's option2; null means the shot isn't tied to one colourway. */
  media: { storagePath: string; alt: string | null; color: string | null }[];
}

export interface CollectionData {
  title: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  products: CatalogProduct[];
}

export interface CollectionSummary {
  handle: string;
  title: string;
  description: string | null;
}

export interface RatingSummary {
  average: number;
  count: number;
}
