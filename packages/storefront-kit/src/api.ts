import { failures } from '@store/analytics';
import type {
  Cart,
  CheckoutResult,
  CmsPage,
  OrderSummary,
  PaymentMethod,
  TrackingResult,
  Article,
  ArticleSummary,
} from './types';
import { createBlogApi } from './blog';
import { createYogaApi } from './yoga'; // yoga (client module, see YOGA.md)
import { createConsultationApi } from './consultation'; // consultation (client module, see CONSULTATION.md)

/**
 * Typed client for the commerce engine API.
 *
 * One factory, no globals: a storefront calls `createStoreApi({ baseUrl, mediaBaseUrl })` once and
 * passes the result around. Everything the original CARIBOUELK storefront read from `process.env`
 * is an argument here, so the same code runs in any client's storefront (or in a test).
 */

export interface StoreApiConfig {
  /** API origin, e.g. https://api.example.com (no trailing slash needed). */
  baseUrl: string;
  /** Public base for product images (a CDN, or the Supabase `product-media` bucket URL). */
  mediaBaseUrl?: string;
}

export interface ApiError extends Error {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

interface ReqOpts {
  cartToken?: string;
  bearer?: string;
  idempotencyKey?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body?: any;
  method?: string;
}

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]', '::1'];

/**
 * In local development the base is `http://localhost:4000`, right on the machine running the
 * servers and wrong on a phone opening the site over the LAN, where `localhost` is the phone.
 * When the page was opened on a non-loopback host, point a loopback base at that same host.
 * A deployed base is not loopback and is left alone.
 */
function resolveBase(base: string): string {
  const clean = base.replace(/\/+$/, '');
  if (typeof window === 'undefined') return clean;
  try {
    const url = new URL(clean);
    if (LOOPBACK.includes(url.hostname) && !LOOPBACK.includes(window.location.hostname)) {
      url.hostname = window.location.hostname;
      return url.toString().replace(/\/$/, '');
    }
  } catch {
    /* fall through to the configured base */
  }
  return clean;
}

/**
 * Collapse ids and query strings out of a path so `/v1/carts/9f3…/items/77a…` groups as one
 * route in analytics, and customer-specific values never reach an event.
 */
export function pathShape(path: string): string {
  return path
    .split('?')[0]!
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    // Post and page slugs can name a condition.
    .replace(/^(\/v1\/(?:articles|pages))\/[^/]+/, '$1/:slug')
    .replace(/\/(?=[^/]*\d)[^/]{6,}(?=\/|$)/g, '/:id');
}

export interface CheckoutInput {
  cartId: string;
  email: string;
  phone: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  shippingAddress: any;
  paymentMethod: PaymentMethod;
  code?: string | null;
  /** Consent for WhatsApp order updates, captured at checkout. */
  whatsappOptIn?: boolean;
  /** Meta's `_fbp` / `_fbc`, so the server-side Conversions API copy can be attributed. */
  fbp?: string;
  fbc?: string;
  /**
   * The signed-in buyer's own prescription, when the cart has a prescription-only item and the
   * store's prescription gate is on (the quote's `prescriptionMode` is not null).
   */
  prescriptionId?: string;
}

export interface Serviceability {
  pincode: string;
  serviceable: boolean;
  cod: boolean;
  prepaid: boolean;
  city: string | null;
  state: string | null;
  source: 'delhivery' | 'shiprocket' | 'fallback';
}

export interface ReturnEligibility {
  eligible: boolean;
  reason?: string;
  windowClosesAt?: string | null;
  deliveredAt?: string | null;
}

export interface ReturnRequest {
  id: string;
  status: string;
  reason: string;
  comment: string | null;
  refundAmount: number;
  waybill: string | null;
  trackingUrl: string | null;
  requestedAt: string;
  items: {
    id: string;
    orderItemId: string;
    quantity: number;
    refundAmount: number;
    productTitle: string;
    variantTitle: string | null;
  }[];
}

export interface ReturnsView {
  eligibility: ReturnEligibility;
  returns: ReturnRequest[];
  reasons: string[];
}

/** A row from the customer's address book, written by checkout and listed on the account page. */
export interface SavedAddress {
  id: string;
  name: string | null;
  phone: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  isDefault: boolean;
}

export interface WishlistEntry {
  id: string;
  productId: string;
  createdAt: string;
  handle: string;
  title: string;
  priceAmount: number;
  compareAtAmount: number | null;
  imagePath: string | null;
  available: boolean;
}

export interface ReviewSummary {
  average: number;
  count: number;
  /** Index 0 = 1★ … index 4 = 5★. */
  distribution: [number, number, number, number, number];
}

export interface ProductReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  author: string;
  isVerifiedPurchase: boolean;
  staffReply: string | null;
  staffReplyAt: string | null;
  createdAt: string;
  isMine: boolean;
  /** Only present on the viewer's own review. */
  status?: 'pending' | 'approved' | 'rejected';
}

export interface ReviewsPage {
  summary: ReviewSummary;
  reviews: ProductReview[];
  mine: ProductReview | null;
  hasMore: boolean;
}

export interface ReviewEligibility {
  canReview: boolean;
  verifiedPurchase: boolean;
  existing: ProductReview | null;
}

export type ReviewSort = 'recent' | 'helpful' | 'highest' | 'lowest';

/** The website booking form (POST /v1/appointments). Only `name` and `phone` are required. */
export interface AppointmentRequest {
  name: string;
  /** Any common format; the API normalises it and refuses one it can't read. */
  phone: string;
  email?: string;
  topic?: string;
  location?: string;
  /** YYYY-MM-DD, today to 90 days ahead (India time). */
  preferredDate?: string;
  /** Where the request came from. Left out by the booking form; the chat widget sends `chatbot`. */
  source?: 'chatbot';
  /** A visit to arrange, or a question to answer. Left out means an appointment. */
  kind?: 'appointment' | 'enquiry';
  /** Honeypot: render it hidden from people and send whatever it holds (empty for a person). */
  website?: string;
}

/** Must stay in step with the SOURCES enum the API validates against. */
export type NewsletterSource = 'footer_band' | 'popup' | 'checkout' | 'account';

export function createStoreApi(config: StoreApiConfig) {
  const base = () => resolveBase(config.baseUrl);
  const media = (config.mediaBaseUrl ?? '').replace(/\/+$/, '');

  /** Resolve a product-media storage path to a URL, or null for a placeholder. */
  function mediaUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    if (/^https?:\/\//.test(path)) return path;
    if (!media) return null;
    return `${media}/${path.replace(/^\//, '')}`;
  }

  async function request<T>(path: string, opts: ReqOpts = {}): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (opts.cartToken) headers['x-cart-token'] = opts.cartToken;
    if (opts.bearer) headers['authorization'] = `Bearer ${opts.bearer}`;
    if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;

    const method = opts.method ?? (opts.body ? 'POST' : 'GET');
    const startedAt = Date.now();
    let res: Response;
    try {
      res = await fetch(`${base()}${path}`, {
        method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      // No response at all: offline, DNS, CORS, or the API being down. Status 0 marks it.
      // A navigation cancelling its own in-flight request is not a failure.
      if ((err as Error)?.name !== 'AbortError') {
        failures.apiRequestFailed({
          path: pathShape(path),
          method,
          status: 0,
          code: 'network_error',
          durationMs: Date.now() - startedAt,
        });
      }
      throw err;
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = text ? JSON.parse(text) : (undefined as any);
    if (!res.ok) {
      failures.apiRequestFailed({
        path: pathShape(path),
        method,
        status: res.status,
        code: typeof data?.error === 'string' ? data.error : null,
        durationMs: Date.now() - startedAt,
      });
      const err = new Error(data?.error ?? `API ${res.status}`) as ApiError;
      err.status = res.status;
      err.body = data;
      throw err;
    }
    return data as T;
  }

  const cart = {
    create: (variantId: string, quantity: number) =>
      request<Cart>('/v1/carts', { body: { variantId, quantity } }),
    get: (id: string, token: string, method: PaymentMethod = 'prepaid', code?: string | null) =>
      request<Cart>(`/v1/carts/${id}?method=${method}${code ? `&code=${encodeURIComponent(code)}` : ''}`, {
        cartToken: token,
      }),
    addItem: (id: string, token: string, variantId: string, quantity: number) =>
      request<Cart>(`/v1/carts/${id}/items`, { cartToken: token, body: { variantId, quantity } }),
    updateItem: (id: string, token: string, itemId: string, quantity: number) =>
      request<Cart>(`/v1/carts/${id}/items/${itemId}`, {
        cartToken: token,
        method: 'PATCH',
        body: { quantity },
      }),
    removeItem: (id: string, token: string, itemId: string) =>
      request<Cart>(`/v1/carts/${id}/items/${itemId}`, { cartToken: token, method: 'DELETE' }),
    applyDiscount: (id: string, token: string, code: string | null, method: PaymentMethod) =>
      request<Cart>(`/v1/carts/${id}/discount`, { cartToken: token, body: { code, method } }),
  };

  const checkout = {
    create: (input: CheckoutInput, cartToken: string, idempotencyKey: string, bearer?: string) =>
      request<CheckoutResult>('/v1/checkout', { body: input, cartToken, idempotencyKey, bearer }),
    serviceability: (pincode: string) =>
      request<Serviceability>(`/v1/checkout/serviceability?pincode=${encodeURIComponent(pincode)}`),
    verify: (input: {
      orderId: string;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    }) => request<{ status: string }>('/v1/checkout/verify', { body: input }),
  };

  const orders = {
    list: (bearer: string) => request<OrderSummary[]>('/v1/orders', { bearer }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    get: (id: string, bearer: string) => request<any>(`/v1/orders/${id}`, { bearer }),
    track: (number: string, contact: string) =>
      request<TrackingResult>(
        `/v1/track?number=${encodeURIComponent(number)}&contact=${encodeURIComponent(contact)}`,
      ),
    returns: (id: string, bearer: string) => request<ReturnsView>(`/v1/orders/${id}/returns`, { bearer }),
    requestReturn: (
      id: string,
      bearer: string,
      body: { items: { orderItemId: string; quantity: number }[]; reason: string; comment?: string | null },
    ) => request<ReturnRequest>(`/v1/orders/${id}/returns`, { bearer, body }),
  };

  const appointments = {
    /**
     * Always `{ ok: true }` on success; a 400 carries `fields` naming what to fix. A 404
     * `not_found` means the store has website bookings switched off (feature flag `appointments`).
     */
    create: (input: AppointmentRequest) =>
      request<{ ok: true }>('/v1/appointments', { body: { website: '', ...input } }),
  };

  const account = {
    /** Default first: the API orders by isDefault desc. */
    addresses: (bearer: string) => request<SavedAddress[]>('/v1/account/addresses', { bearer }),
  };

  const wishlist = {
    list: (bearer: string) => request<WishlistEntry[]>('/v1/account/wishlist', { bearer }),
    add: (bearer: string, productId: string) =>
      request<{ id: string; productId: string }>('/v1/account/wishlist', { bearer, body: { productId } }),
    remove: (bearer: string, productId: string) =>
      request<void>(`/v1/account/wishlist/${productId}`, { bearer, method: 'DELETE' }),
  };

  const reviews = {
    list: (
      productId: string,
      opts: { limit?: number; offset?: number; sort?: ReviewSort; rating?: number } = {},
      bearer?: string,
    ) => {
      const q = new URLSearchParams();
      if (opts.limit) q.set('limit', String(opts.limit));
      if (opts.offset) q.set('offset', String(opts.offset));
      if (opts.sort) q.set('sort', opts.sort);
      if (opts.rating) q.set('rating', String(opts.rating));
      const qs = q.toString();
      return request<ReviewsPage>(`/v1/products/${productId}/reviews${qs ? `?${qs}` : ''}`, { bearer });
    },
    eligibility: (bearer: string, productId: string) =>
      request<ReviewEligibility>(`/v1/account/reviews/eligibility?productId=${encodeURIComponent(productId)}`, {
        bearer,
      }),
    submit: (
      bearer: string,
      input: { productId: string; rating: number; title?: string | null; body?: string | null },
    ) => request<ProductReview>('/v1/account/reviews', { bearer, body: input }),
    remove: (bearer: string, productId: string) =>
      request<void>(`/v1/account/reviews/${productId}`, { bearer, method: 'DELETE' }),
  };

  const newsletter = {
    /** Resolves for a new *and* an already-subscribed address: the API doesn't distinguish. */
    subscribe: (email: string, source: NewsletterSource) =>
      request<{ status: 'subscribed' }>('/v1/newsletter', { body: { email, source } }),
  };

  const pages = {
    get: (slug: string) => request<CmsPage>(`/v1/pages/${encodeURIComponent(slug)}`),
  };

  const journal = {
    list: () => request<ArticleSummary[]>('/v1/articles'),
    get: (slug: string) => request<Article>(`/v1/articles/${encodeURIComponent(slug)}`),
  };

  /**
   * Store-wide feature switches (`{ cod: false, email_login: true, ... }`) for deciding what to show.
   * Keys are declared in @store/core's FEATURE_FLAGS; a key missing here means off.
   */
  const features = () => request<{ features: Partial<Record<string, boolean>> }>('/v1/features').then((r) => r.features);

  const auth = {
    /** Which channels can deliver a phone sign-in code right now. Neither: offer Google (and email when `email_login` is on). */
    channels: () => request<{ whatsapp: boolean; sms: boolean }>('/v1/auth/channels'),
    /** Send this phone's next code by SMS ("Didn't get it on WhatsApp?"). Always resolves `{ok:true}`. */
    otpChannel: (phone: string, channel: 'sms') =>
      request<{ ok: boolean }>('/v1/auth/otp-channel', { body: { phone, channel } }),
  };

  return {
    request,
    mediaUrl,
    features,
    cart,
    checkout,
    orders,
    appointments,
    account,
    wishlist,
    reviews,
    newsletter,
    pages,
    journal,
    blog: createBlogApi(request),
    yoga: createYogaApi(request), // yoga (client module, see YOGA.md)
    consultation: createConsultationApi(request), // consultation (client module, see CONSULTATION.md)
    auth,
  };
}

export type StoreApi = ReturnType<typeof createStoreApi>;
