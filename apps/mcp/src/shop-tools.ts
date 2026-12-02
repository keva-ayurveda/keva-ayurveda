import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiError, api, type Caller } from './api';
import { brandSlug, env, storefrontHost } from './env';
import { recommendSize, resolveFit, chartRows, type Fit } from './sizes';

/**
 * The shopper connector. One tool set, served two ways:
 *
 *   /shop/mcp      anyone, no sign-in: search, product details, stock and delivery, size advice,
 *                  policies, order tracking by number + contact, and a cart link to check out.
 *   /account/mcp   the same, plus the signed-in shopper's orders and wishlist, limited to the
 *                  permissions they ticked at the consent screen.
 *
 * Nothing here can pay, place an order, apply a discount or change an address. The furthest an
 * assistant gets is a cart link the shopper opens and pays for on the storefront.
 */

export interface ShopUser {
  userId: string;
  scopes: string[];
}

const INSTRUCTIONS = [
  `${env.brandName} online store.`,
  env.shopBlurb,
  'Prices are in Indian rupees. Use get_policies for shipping, returns and payment terms, and the other tools for prices, stock and delivery instead of guessing; quote the product link so the shopper can check.',
  `To buy, call create_cart_link and give the shopper the link: they review the cart and pay on ${storefrontHost}. You cannot pay or place orders.`,
  'Stock is not held by a cart link; availability and price are confirmed at checkout.',
].filter(Boolean).join(' ');

const MAX_CHARS = 40_000;
const CALLS_PER_MINUTE = 60;
const TRACK_PER_MINUTE = 10;
const calls = new Map<string, number[]>();

function underLimit(bucket: string, max: number): boolean {
  const now = Date.now();
  const recent = (calls.get(bucket) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= max) {
    calls.set(bucket, recent);
    return false;
  }
  recent.push(now);
  calls.set(bucket, recent);
  if (calls.size > 20_000) calls.delete(calls.keys().next().value!);
  return true;
}

function text(data: unknown) {
  let out = JSON.stringify(data);
  if (out.length > MAX_CHARS) out = out.slice(0, MAX_CHARS) + '\n…[truncated — narrow the search]';
  return { content: [{ type: 'text' as const, text: out }] };
}

function failure(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

class ToolError extends Error {}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// ------------------------------------------------------------------------------------- helpers

const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

function productUrl(handle: string): string {
  return `${env.storefrontUrl}/products/${encodeURIComponent(handle)}?utm_source=ai-agent&utm_medium=mcp`;
}

function imageUrl(path: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return `${env.mediaBaseUrl}/${path.replace(/^\//, '')}`;
}

/** Product copy is authored as HTML bullet lists; flatten to readable sentences. */
function plain(html: string | null | undefined, max = 1500): string {
  if (!html) return '';
  const out = html
    .replace(/<\/(li|p|h[1-6]|div)>/gi, '. ')
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[✔✓✅•◦▪●■►▶→]+/g, '. ')
    .replace(/\s*\.\s*(\.\s*)+/g, '. ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim();
  return out.length > max ? `${out.slice(0, max).trim()}…` : out;
}

// ------------------------------------------------------------------------------------- catalogue cache

interface CatalogVariant {
  id: string;
  size: string | null;
  colour: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  inStock: boolean;
}
interface CatalogProduct {
  id: string;
  handle: string;
  title: string;
  productType: string | null;
  tags: string[];
  description: string | null;
  customPrintEligible: boolean;
  imagePath: string | null;
  collections: string[];
  variants: CatalogVariant[];
}

const CATALOG_TTL_MS = 60_000;
let catalogCache: { at: number; data: CatalogProduct[] } | null = null;
let catalogInflight: Promise<CatalogProduct[]> | null = null;

/** The whole active catalogue (~40 products), cached a minute so search never pages the API. */
async function catalog(): Promise<CatalogProduct[]> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.data;
  catalogInflight ??= api<{ products: CatalogProduct[] }>({ kind: 'public' }, '/v1/catalog/products')
    .then((r) => {
      catalogCache = { at: Date.now(), data: r.products };
      return r.products;
    })
    .finally(() => {
      catalogInflight = null;
    });
  return catalogInflight;
}

async function findProduct(handle: string): Promise<CatalogProduct> {
  const h = norm(handle).replace(/^.*\/products\//, '').split(/[?#]/)[0]!;
  const p = (await catalog()).find((x) => x.handle === h);
  if (!p) throw new ToolError(`No product with handle "${handle}". Use search_products to find the right one.`);
  return p;
}

const fitOf = (p: CatalogProduct): Fit => resolveFit({ tags: p.tags, title: p.title });
const uniq = <T,>(xs: (T | null)[]) => Array.from(new Set(xs.filter((x): x is T => x !== null)));

function summary(p: CatalogProduct) {
  const prices = p.variants.map((v) => v.priceAmount).filter((n) => n > 0);
  const from = prices.length ? Math.min(...prices) : 0;
  const compare = p.variants.map((v) => v.compareAtAmount ?? 0).reduce((a, b) => Math.max(a, b), 0);
  return {
    handle: p.handle,
    title: p.title,
    fit: fitOf(p),
    price: from ? rupees(from) : null,
    ...(compare > from ? { compareAtPrice: rupees(compare) } : {}),
    colours: uniq(p.variants.map((v) => v.colour)),
    sizesInStock: uniq(p.variants.filter((v) => v.inStock).map((v) => v.size)),
    url: productUrl(p.handle),
    image: imageUrl(p.imagePath),
  };
}

function matchVariant(p: CatalogProduct, size?: string, colour?: string) {
  return p.variants.filter(
    (v) => (!size || norm(v.size) === norm(size)) && (!colour || norm(v.colour).includes(norm(colour))),
  );
}

// ------------------------------------------------------------------------------------- policies

let factsCache: { at: number; text: string } | null = null;

/** The "Facts" block of the storefront's /llms.txt: one place the brand keeps these current. */
async function storeFacts(): Promise<string> {
  if (factsCache && Date.now() - factsCache.at < 10 * 60_000) return factsCache.text;
  const res = await fetch(`${env.storefrontUrl}/llms.txt`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`llms.txt ${res.status}`);
  const body = await res.text();
  const m = body.match(/## Facts\s*\n([\s\S]*?)(\n## |$)/);
  const facts = (m?.[1] ?? '').trim();
  factsCache = { at: Date.now(), text: facts };
  return facts;
}

const POLICY_SLUGS = {
  shipping: 'shipping-policy',
  returns: 'return-refund-policy',
  privacy: 'privacy-policy',
  terms: 'terms-and-conditions',
} as const;

// ------------------------------------------------------------------------------------- server

/**
 * @param user   the signed-in shopper on /account/mcp, or null on the public /shop/mcp
 * @param bucket rate-limit key: the shopper id, or the caller's IP for anonymous use
 */
export function buildShopServer(user: ShopUser | null, bucket: string): McpServer {
  const server = new McpServer(
    { name: user ? `${brandSlug}-account` : `${brandSlug}-shop`, version: '0.3.0' },
    { instructions: INSTRUCTIONS },
  );
  const campaign = user ? 'account-connector' : 'shop-connector';
  const asCustomer = (): Caller => ({ kind: 'customer', userId: user!.userId, scopes: user!.scopes });

  function tool<S extends z.ZodRawShape>(
    name: string,
    title: string,
    description: string,
    shape: S,
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>,
    opts: { write?: boolean; scope?: string; limit?: number } = {},
  ) {
    server.registerTool(
      name,
      {
        title,
        description,
        inputSchema: shape,
        annotations: opts.write
          ? { title, readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
          : { title, ...READ_ONLY },
      },
      (async (args: z.objectOutputType<S, z.ZodTypeAny>) => {
        if (!underLimit(bucket, CALLS_PER_MINUTE)) return failure('Too many requests. Wait a minute and try again.');
        if (opts.limit && !underLimit(`${name}:${bucket}`, opts.limit)) {
          return failure('Too many attempts for this tool. Wait a minute and try again.');
        }
        if (opts.scope && !user?.scopes.includes(opts.scope)) {
          return failure(`The shopper did not allow this when connecting. They can disconnect and connect again with "${opts.scope}" ticked.`);
        }
        const started = Date.now();
        try {
          const result = text(await handler(args));
          console.log(JSON.stringify({ evt: 'shop_tool', tool: name, signedIn: !!user, ms: Date.now() - started, ok: true }));
          return result;
        } catch (err) {
          console.log(JSON.stringify({ evt: 'shop_tool', tool: name, signedIn: !!user, ms: Date.now() - started, ok: false }));
          if (err instanceof ToolError) return failure(err.message);
          if (err instanceof ApiError) {
            if (err.status === 404) return failure('Not found.');
            if (err.status === 401 || err.status === 403) {
              return failure('The store refused this request. The shopper may need to reconnect their account.');
            }
            if (err.status === 409) return failure(`Not possible: ${err.message}`);
            return failure(`The store returned an error (${err.status}). Try again shortly.`);
          }
          return failure('Could not reach the store. Try again shortly.');
        }
      }) as never,
    );
  }

  // ---------------------------------------------------------------- browse
  tool(
    'search_products',
    'Search products',
    'Search the catalogue by words, fit, size, colour and maximum price. Returns up to `limit` products with price, colours, sizes in stock, link and image.',
    {
      query: z.string().max(100).optional().describe('Words to match against name, tags, collection and description'),
      fit: z.enum(['oversized', 'regular', 'polo']).optional(),
      size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL']).optional().describe('Only products with this size in stock'),
      colour: z.string().max(30).optional(),
      maxPriceRupees: z.number().int().positive().optional(),
      includeOutOfStock: z.boolean().default(false),
      limit: z.number().int().min(1).max(25).default(10),
    },
    async ({ query, fit, size, colour, maxPriceRupees, includeOutOfStock, limit }) => {
      const words = norm(query).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !['tshirt', 't', 'shirt', 'tee', 'tees', 'men', 'for', 'mens'].includes(w));
      const rows = (await catalog())
        .map((p) => {
          if (fit && fitOf(p) !== fit) return null;
          const variants = p.variants.filter(
            (v) =>
              (includeOutOfStock || v.inStock) &&
              (!size || norm(v.size) === norm(size)) &&
              (!colour || norm(v.colour).includes(norm(colour))) &&
              (!maxPriceRupees || v.priceAmount <= maxPriceRupees * 100),
          );
          if (!variants.length) return null;
          const title = norm(p.title);
          const tags = norm([...p.tags, p.productType ?? '', ...p.collections, ...uniq(p.variants.map((v) => v.colour))].join(' '));
          const desc = norm(plain(p.description, 4000));
          let score = 0;
          for (const w of words) score += title.includes(w) ? 3 : tags.includes(w) ? 2 : desc.includes(w) ? 1 : 0;
          if (words.length && score === 0) return null;
          return { p, score };
        })
        .filter((r): r is { p: CatalogProduct; score: number } => r !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
      return { count: rows.length, products: rows.map((r) => summary(r.p)) };
    },
  );

  tool(
    'get_product',
    'Product details',
    'Full details for one product by handle (from search_products or a product link on the storefront): description, every size and colour with price and stock, rating summary and link, plus the size chart where the store provides one.',
    { handle: z.string().min(1).max(200) },
    async ({ handle }) => {
      const p = await findProduct(handle);
      const fit = fitOf(p);
      const rating = await api<{ average?: number; count?: number }>({ kind: 'public' }, `/v1/products/${p.id}/reviews/summary`).catch(() => null);
      return {
        ...summary(p),
        description: plain(p.description),
        customPrintAvailable: p.customPrintEligible,
        variants: p.variants.map((v) => ({
          size: v.size,
          colour: v.colour,
          price: rupees(v.priceAmount),
          ...(v.compareAtAmount && v.compareAtAmount > v.priceAmount ? { compareAtPrice: rupees(v.compareAtAmount) } : {}),
          inStock: v.inStock,
        })),
        ...(env.featureSizeAdvisor ? { sizeChart: { fit, measurements: 'garment, flat', rows: chartRows(fit) } } : {}),
        ...(rating && rating.count ? { rating: { average: rating.average, reviews: rating.count } } : {}),
      };
    },
  );

  tool(
    'check_availability',
    'Stock and delivery',
    'Is a size/colour of a product in stock, and can it be delivered to an Indian PIN code (with whether cash on delivery is available there)?',
    {
      handle: z.string().min(1).max(200),
      size: z.string().max(5).optional(),
      colour: z.string().max(30).optional(),
      pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'A 6-digit Indian PIN code').optional(),
    },
    async ({ handle, size, colour, pincode }) => {
      const p = await findProduct(handle);
      const variants = matchVariant(p, size, colour);
      if (!variants.length) {
        throw new ToolError(`${p.title} does not come in ${[size, colour].filter(Boolean).join(' / ')}. Sizes: ${uniq(p.variants.map((v) => v.size)).join(', ')}. Colours: ${uniq(p.variants.map((v) => v.colour)).join(', ') || 'one colour'}.`);
      }
      const delivery = pincode
        ? await api<{ serviceable: boolean; cod: boolean; prepaid: boolean; city?: string | null; state?: string | null }>(
            { kind: 'public' },
            '/v1/checkout/serviceability',
            { query: { pincode } },
          )
        : null;
      return {
        product: p.title,
        url: productUrl(p.handle),
        variants: variants.map((v) => ({ size: v.size, colour: v.colour, price: rupees(v.priceAmount), inStock: v.inStock })),
        ...(delivery
          ? {
              delivery: {
                pincode,
                deliverable: delivery.serviceable,
                cashOnDelivery: delivery.cod,
                place: [delivery.city, delivery.state].filter(Boolean).join(', ') || null,
                estimate: delivery.serviceable ? 'Dispatched in 1–3 business days, then usually 3–5 business days in transit. Free shipping.' : null,
              },
            }
          : {}),
      };
    },
  );

  if (env.featureSizeAdvisor) {
    tool(
      'recommend_size',
      'Size advice',
      'Recommend a size for a product (or a fit) from the shopper\'s body chest measurement or the size they usually wear, with the reason and the full size chart.',
      {
        handle: z.string().max(200).optional().describe('Product handle; or give fit instead'),
        fit: z.enum(['oversized', 'regular', 'polo']).optional(),
        chestInches: z.number().min(25).max(70).optional().describe('Body chest measurement in inches'),
        chestCm: z.number().min(60).max(180).optional(),
        usualSize: z.string().max(5).optional().describe('Size they usually wear, e.g. M or XL'),
        preferLoose: z.boolean().default(false),
      },
      async ({ handle, fit, chestInches, chestCm, usualSize, preferLoose }) => {
        const p = handle ? await findProduct(handle) : null;
        const f = p ? fitOf(p) : fit;
        if (!f) throw new ToolError('Give a product handle or a fit (oversized, regular or polo).');
        const advice = recommendSize(f, { chestInches, chestCm, usualSize, preferLoose });
        const stock = p && advice.size ? matchVariant(p, advice.size).some((v) => v.inStock) : null;
        return { ...(p ? { product: p.title, url: productUrl(p.handle) } : {}), ...advice, ...(stock === null ? {} : { recommendedSizeInStock: stock }) };
      },
    );
  }

  tool(
    'get_policies',
    'Store policies',
    'Shipping, delivery times, returns and exchanges, payment methods and support contacts. With `topic`, returns the full policy text.',
    { topic: z.enum(['shipping', 'returns', 'privacy', 'terms']).optional() },
    async ({ topic }) => {
      if (!topic) return { facts: await storeFacts(), policies: Object.keys(POLICY_SLUGS) };
      const slug = POLICY_SLUGS[topic];
      const pg = await api<{ title: string; body: string | null }>({ kind: 'public' }, `/v1/pages/${slug}`);
      return { title: pg.title, url: `${env.storefrontUrl}/policies/${slug}`, text: plain(pg.body, 12_000) };
    },
  );

  tool(
    'create_cart_link',
    'Create cart link',
    'Put products in a new cart and get a link the shopper opens to review and pay on the storefront (online payment, or COD where available). Returns the quoted total. Does not hold stock or place an order. Ask the shopper to confirm size and colour first.',
    {
      items: z
        .array(
          z.object({
            handle: z.string().min(1).max(200),
            size: z.string().min(1).max(5),
            colour: z.string().max(30).optional().describe('Needed when the product comes in more than one colour'),
            quantity: z.number().int().min(1).max(5).default(1),
          }),
        )
        .min(1)
        .max(10),
    },
    async ({ items }) => {
      const resolved: { variantId: string; quantity: number }[] = [];
      for (const it of items) {
        const p = await findProduct(it.handle);
        const matches = matchVariant(p, it.size, it.colour);
        const colours = uniq(matches.map((v) => v.colour));
        if (!matches.length) throw new ToolError(`${p.title} has no ${[it.size, it.colour].filter(Boolean).join(' / ')}.`);
        if (colours.length > 1) throw new ToolError(`${p.title} comes in ${colours.join(', ')}; say which colour.`);
        const v = matches[0]!;
        if (!v.inStock) throw new ToolError(`${p.title} in ${it.size}${v.colour ? ` / ${v.colour}` : ''} is out of stock.`);
        resolved.push({ variantId: v.id, quantity: it.quantity });
      }

      const [first, ...rest] = resolved;
      const cart = await api<{ id: string; token: string }>({ kind: 'public' }, '/v1/carts', { method: 'POST', body: first });
      for (const line of rest) {
        await api({ kind: 'public' }, `/v1/carts/${cart.id}/items`, { method: 'POST', body: line, cartToken: cart.token });
      }
      const quote = await api<{
        totals: { subtotalAmount: number; discountAmount: number; shippingAmount: number; totalAmount: number };
        lines: { productTitle: string; variantTitle: string | null; quantity: number; lineTotal: number }[];
      }>({ kind: 'public' }, '/v1/checkout/quote', {
        method: 'POST',
        body: { cartId: cart.id, paymentMethod: 'prepaid' },
        cartToken: cart.token,
      });

      // The cart id and token ride in the fragment, which browsers never send to a server, so
      // they stay out of access logs and analytics; only the utm tags travel in the query.
      const link = `${env.storefrontUrl}/cart/open?utm_source=ai-agent&utm_medium=mcp&utm_campaign=${campaign}#c=${cart.id}.${cart.token}`;
      return {
        link,
        lines: quote.lines.map((l) => ({ product: l.productTitle, option: l.variantTitle, quantity: l.quantity, total: rupees(l.lineTotal) })),
        subtotal: rupees(quote.totals.subtotalAmount),
        ...(quote.totals.discountAmount ? { discount: rupees(quote.totals.discountAmount) } : {}),
        shipping: quote.totals.shippingAmount ? rupees(quote.totals.shippingAmount) : 'Free',
        totalIfPaidOnline: rupees(quote.totals.totalAmount),
        note: 'Opening the link replaces whatever is in the cart on that browser. Stock is not held; price and availability are confirmed at checkout, where the shopper pays.',
      };
    },
    { write: true },
  );

  tool(
    'track_order',
    'Track an order',
    'Status and courier tracking for an order, given its order number and the email or phone number used at checkout (the same check as the order tracking page on the storefront).',
    {
      orderNumber: z.string().min(3).max(30),
      emailOrPhone: z.string().min(5).max(254),
    },
    async ({ orderNumber, emailOrPhone }) => {
      const t = await api<Record<string, unknown> & { items?: { productTitle: string; variantTitle: string | null; quantity: number }[] }>(
        { kind: 'public' },
        '/v1/track',
        { query: { number: orderNumber.trim(), contact: emailOrPhone.trim() } },
      );
      return {
        orderNumber: t.orderNumber,
        status: t.status,
        payment: { method: t.paymentMethod, status: t.paymentStatus },
        delivery: t.deliveryStatus,
        placedAt: t.placedAt,
        total: typeof t.totalAmount === 'number' ? rupees(t.totalAmount) : null,
        items: (t.items ?? []).map((i) => ({ product: i.productTitle, option: i.variantTitle, quantity: i.quantity })),
        shipment: t.fulfillment ?? null,
      };
    },
    { limit: TRACK_PER_MINUTE },
  );

  if (!user) return server;

  // ---------------------------------------------------------------- signed-in shopper
  tool(
    'my_orders',
    'My orders',
    "The signed-in shopper's orders, newest first, with status, delivery and total.",
    { limit: z.number().int().min(1).max(50).default(10) },
    async ({ limit }) => {
      const rows = await api<Record<string, unknown>[]>(asCustomer(), '/v1/orders');
      return rows.slice(0, limit).map((o) => ({
        orderNumber: o.orderNumber,
        placedAt: o.placedAt ?? o.createdAt,
        status: o.status,
        payment: { method: o.paymentMethod, status: o.paymentStatus },
        delivery: o.deliveryStatus,
        total: typeof o.totalAmount === 'number' ? rupees(o.totalAmount) : null,
      }));
    },
    { scope: 'orders:read' },
  );

  tool(
    'get_my_order',
    'My order details',
    "One of the signed-in shopper's orders by order number: items, amounts, delivery status and courier tracking. The delivery address is shown as city and PIN code only.",
    { orderNumber: z.string().min(3).max(30) },
    async ({ orderNumber }) => {
      const rows = await api<{ id: string; orderNumber: string }[]>(asCustomer(), '/v1/orders');
      const hit = rows.find((o) => norm(o.orderNumber) === norm(orderNumber).replace(/^#/, ''));
      if (!hit) throw new ToolError(`No order ${orderNumber} on this account. Use my_orders to list them.`);
      const o = await api<Record<string, unknown> & {
        items?: { productTitle: string; variantTitle: string | null; quantity: number; totalAmount: number }[];
        fulfillments?: { carrier?: string; trackingNumber?: string; trackingUrl?: string; shippedAt?: string; deliveredAt?: string }[];
        shippingAddress?: { city?: string; state?: string; pincode?: string; zip?: string };
      }>(asCustomer(), `/v1/orders/${hit.id}`);
      const addr = o.shippingAddress ?? {};
      return {
        orderNumber: o.orderNumber,
        placedAt: o.placedAt ?? o.createdAt,
        status: o.status,
        payment: { method: o.paymentMethod, status: o.paymentStatus },
        delivery: o.deliveryStatus,
        items: (o.items ?? []).map((i) => ({ product: i.productTitle, option: i.variantTitle, quantity: i.quantity, total: rupees(i.totalAmount) })),
        amounts: {
          subtotal: typeof o.subtotalAmount === 'number' ? rupees(o.subtotalAmount) : null,
          discount: typeof o.discountAmount === 'number' && o.discountAmount ? rupees(o.discountAmount) : null,
          total: typeof o.totalAmount === 'number' ? rupees(o.totalAmount) : null,
        },
        shipTo: [addr.city, addr.state, addr.pincode ?? addr.zip].filter(Boolean).join(', ') || null,
        shipments: (o.fulfillments ?? []).map((f) => ({
          carrier: f.carrier,
          trackingNumber: f.trackingNumber,
          trackingUrl: f.trackingUrl,
          shippedAt: f.shippedAt,
          deliveredAt: f.deliveredAt,
        })),
        manageOnline: `${env.storefrontUrl}/account/orders/${hit.id}`,
      };
    },
    { scope: 'orders:read' },
  );

  tool(
    'my_wishlist',
    'My wishlist',
    "Products the signed-in shopper has saved, with price, availability and link.",
    {},
    async () => {
      const rows = await api<{ handle: string; title: string; priceAmount: number; available: boolean; createdAt: string }[]>(
        asCustomer(),
        '/v1/account/wishlist',
      );
      return rows.map((r) => ({ handle: r.handle, title: r.title, price: rupees(r.priceAmount), available: r.available, savedAt: r.createdAt, url: productUrl(r.handle) }));
    },
    { scope: 'wishlist:write' },
  );

  tool(
    'add_to_wishlist',
    'Save to wishlist',
    "Save a product to the signed-in shopper's wishlist. Saving one that is already there does nothing.",
    { handle: z.string().min(1).max(200) },
    async ({ handle }) => {
      const p = await findProduct(handle);
      await api(asCustomer(), '/v1/account/wishlist', { method: 'POST', body: { productId: p.id } });
      return { saved: p.title, url: productUrl(p.handle) };
    },
    { scope: 'wishlist:write', write: true },
  );

  tool(
    'remove_from_wishlist',
    'Remove from wishlist',
    "Remove a product from the signed-in shopper's wishlist.",
    { handle: z.string().min(1).max(200) },
    async ({ handle }) => {
      const p = await findProduct(handle);
      await api(asCustomer(), `/v1/account/wishlist/${p.id}`, { method: 'DELETE' });
      return { removed: p.title };
    },
    { scope: 'wishlist:write', write: true },
  );

  return server;
}
