/**
 * Meta Conversions API — the server-side copy of the browser's Purchase event.
 *
 * Why it exists: the browser pixel is the copy that gets lost. Ad blockers drop it outright,
 * Safari's ITP caps the cookies it depends on, and iOS users who declined tracking never send
 * it. That loss is not random — it is concentrated in exactly the segments that convert — so
 * without a server copy, Meta both under-reports revenue and optimises against a biased
 * sample. This copy leaves from our own server and always lands.
 *
 * Both copies are sent deliberately and collapse into one conversion because they share an
 * `event_id`: the order number, verbatim on both sides. The browser half lives in
 * packages/analytics (`ecommerce.orderPlaced`). Changing the id on one side alone would
 * double every purchase in Ads Manager — a failure that looks like a good week.
 *
 * Everything here is best-effort. A failed conversion event must never fail a paid order, so
 * no caller awaits a result that matters and every path resolves rather than throws.
 */
import { createHash } from 'node:crypto';
import { db, schema } from '@store/db';
import { brand } from './brand';
import { sensitiveCatalog } from './sensitive-catalog';
import { eq, inArray } from 'drizzle-orm';

const GRAPH_VERSION = 'v21.0';

/**
 * Every event needs an `event_source_url` — the page the conversion happened on. Meta uses it
 * for attribution and for URL-based campaign rules, and its Diagnostics tab raises an active
 * error on any server event that omits it. The browser knows the exact URL and sends it; the
 * two server paths that have no browser behind them (the Razorpay webhook, and anything the
 * beacon sent without one) fall back to the canonical page the event belongs to, which is
 * still a truthful, attributable URL rather than nothing at all.
 */
const SITE_URL = brand.siteUrl;

/**
 * The page a Purchase happens on: the order confirmation the shopper lands on after paying.
 * Order-number-specific, not just the bare route, so Meta's URL-based rules see the exact
 * success screen rather than the checkout page the request happened to originate from.
 */
const purchaseSourceUrl = (orderNumber: string) => `${SITE_URL}/checkout/confirmation/${orderNumber}`;

/**
 * Sensitive catalogue: a page path ("/products/diabetes-care-churna", "/search?q=piles") sent to
 * Meta is a health disclosure tied to an ad profile. Keep the origin, which still satisfies
 * Meta's event_source_url requirement, and drop everything after it.
 */
function sourceUrlFor(url: string): string {
  if (!sensitiveCatalog) return url;
  try {
    return new URL(url).origin;
  } catch {
    return new URL(SITE_URL).origin;
  }
}

type Log = { info: (msg: string) => void; error: (err: unknown) => void };

/**
 * POST a batch to the Conversions API. Resolves on failure rather than throwing — every caller
 * is off the critical path and a conversion report must never fail the thing that caused it.
 */
async function postEvents(
  cfg: { pixelId: string; token: string },
  events: Record<string, unknown>[],
  label: string,
  log?: Log,
): Promise<void> {
  /**
   * The token rides in the body, not the query string. URLs end up in proxy logs, APM traces
   * and fetch error messages; a request body does not. The Graph API accepts `access_token` as
   * a body parameter on any POST.
   */
  const body = {
    data: events,
    access_token: cfg.token,
    ...(process.env.META_CAPI_TEST_CODE
      ? { test_event_code: process.env.META_CAPI_TEST_CODE }
      : {}),
  };

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${cfg.pixelId}/events`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    },
  );

  if (!res.ok) {
    // Body, not just status: Meta returns the actual reason (bad token, malformed user_data)
    // in it, and without that a silent 400 is indistinguishable from a working integration.
    const detail = await res.text().catch(() => '');
    log?.error(new Error(`Meta CAPI ${res.status}: ${detail.slice(0, 500)}`));
    return;
  }
  // `events_received` is what says Meta recorded the event, and `fbtrace_id` is what Meta
  // support (and Events Manager's Diagnostics) can look a specific send up by. Logging both
  // makes a double send countable from the log alone: one line per send, per order.
  const reply = (await res.json().catch(() => null)) as
    | { events_received?: number; fbtrace_id?: string }
    | null;
  log?.info(
    `Meta CAPI ${label} sent${process.env.META_CAPI_TEST_CODE ? ' [TEST CODE]' : ''}` +
      ` received=${reply?.events_received ?? '?'} trace=${reply?.fbtrace_id ?? '?'}`,
  );
}

/** Meta requires SHA-256 hex of a normalised value. Empty in → nothing out, never a hash of ''. */
function hash(value: string | null | undefined): string | undefined {
  const v = (value ?? '').trim().toLowerCase();
  if (!v) return undefined;
  return createHash('sha256').update(v).digest('hex');
}

/**
 * Meta matches phone numbers as digits with a country code and no punctuation. Indian numbers
 * reach us in several shapes (`+91 98765 43210`, `9876543210`, `919876543210`), and a bare
 * ten-digit number hashed without the 91 matches nothing at all — so normalise before hashing
 * rather than after, which is the whole difference between a matched conversion and a wasted one.
 */
function hashPhone(raw: string | null | undefined): string | undefined {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return undefined;
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return createHash('sha256').update(withCountry).digest('hex');
}

/** Browser-derived signals, when the caller genuinely has the customer's own request. */
export interface ClientContext {
  ip?: string | null;
  userAgent?: string | null;
  /** The `_fbp` cookie, and `_fbc` derived from an `fbclid`. Meta's strongest match signals. */
  fbp?: string | null;
  fbc?: string | null;
  /** The page the event happened on. Falls back to the canonical URL when the caller has none. */
  sourceUrl?: string | null;
  /**
   * The shopper's ad-consent answer, when the caller knows it. On a sensitive catalogue the
   * Purchase is only sent when this is true: the order row does not yet record consent, so a
   * caller that cannot vouch for it sends nothing rather than a health purchase to Meta.
   */
  adsConsent?: boolean | null;
}

function configured(): { pixelId: string; token: string } | null {
  const pixelId = process.env.META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixelId || !token) return null;
  return { pixelId, token };
}

/**
 * Sends the Purchase for an order that has just been placed (COD) or paid (prepaid).
 *
 * Reads the order back from the database rather than taking totals from the caller: this runs
 * on both the checkout path and the Razorpay webhook, and the figure reported to Meta has to
 * be the one actually committed, not one recomputed differently at two call sites.
 */
export async function sendPurchaseEvent(
  orderId: string,
  client: ClientContext = {},
  log?: { info: (msg: string) => void; error: (err: unknown) => void },
): Promise<void> {
  const cfg = configured();
  if (!cfg || !db) return;
  if (sensitiveCatalog && client.adsConsent !== true) {
    log?.info(`Meta CAPI Purchase skipped for order ${orderId}: sensitive catalogue, no ad consent on record`);
    return;
  }

  try {
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    if (!order) return;

    /**
     * The handle, not the variant or product UUID. The browser reports `content_ids` as
     * handles (see productKey in packages/analytics), and the two copies of one conversion
     * disagreeing on which products it contained would break catalogue attribution even
     * though the event_id still deduplicates them.
     */
    const items = await db
      .select({
        handle: schema.products.handle,
        quantity: schema.orderItems.quantity,
        unitPriceAmount: schema.orderItems.unitPriceAmount,
      })
      .from(schema.orderItems)
      .leftJoin(schema.variants, eq(schema.orderItems.variantId, schema.variants.id))
      .leftJoin(schema.products, eq(schema.variants.productId, schema.products.id))
      .where(eq(schema.orderItems.orderId, order.id));

    // A deleted product leaves a null handle. Drop those rather than sending `null` ids, which
    // Meta accepts and then silently fails to match against the catalogue.
    const contents = items
      .filter((i): i is typeof i & { handle: string } => !!i.handle)
      .map((i) => ({
        id: i.handle,
        quantity: i.quantity,
        item_price: Math.round(i.unitPriceAmount) / 100,
      }));

    const userData: Record<string, unknown> = {};
    const em = hash(order.email);
    const ph = hashPhone(order.phone);
    if (em) userData.em = [em];
    if (ph) userData.ph = [ph];
    // Ties the conversion to the signed-in person across devices; guests simply have none.
    if (order.customerId) userData.external_id = [hash(order.customerId)!];
    if (client.ip) userData.client_ip_address = client.ip;
    if (client.userAgent) userData.client_user_agent = client.userAgent;

    /**
     * fbp/fbc come off the order, not the caller.
     *
     * Only one of the two Purchase paths has a customer request behind it: COD reports from
     * the checkout handler, prepaid reports from confirmOrderPaid, which runs under a Razorpay
     * webhook. Reading these from the request would therefore have covered COD and silently
     * left every prepaid conversion without the click that earned it. The columns are written
     * once at checkout, where the shopper's own browser is talking to us, so both paths get
     * them for free.
     *
     * An explicit ClientContext still wins, for callers that genuinely know better.
     */
    const fbp = client.fbp ?? order.fbp;
    const fbc = client.fbc ?? order.fbc;
    if (fbp) userData.fbp = fbp;
    if (fbc) userData.fbc = fbc;

    // Nothing to match on means Meta rejects the event anyway — don't spend the request.
    if (!Object.keys(userData).length) return;

    await postEvents(
      cfg,
      [
        {
          event_name: 'Purchase',
          // Seconds, and Meta rejects anything older than 7 days. `placedAt` is the truthful
          // moment; fall back to now for an order that somehow has none.
          event_time: Math.floor((order.placedAt ?? new Date()).getTime() / 1000),
          event_id: order.orderNumber,
          action_source: 'website',
          event_source_url: sourceUrlFor(client.sourceUrl || purchaseSourceUrl(order.orderNumber)),
          user_data: userData,
          custom_data: {
            currency: order.currency ?? 'INR',
            value: Math.round(order.totalAmount) / 100,
            // Sensitive catalogue: the value and the count, never which products.
            ...(sensitiveCatalog
              ? {}
              : { content_type: 'product', content_ids: contents.map((c) => c.id), contents }),
            num_items: contents.reduce((n, c) => n + c.quantity, 0),
            order_id: order.orderNumber,
          },
        },
      ],
      `Purchase ${order.orderNumber}`,
      log,
    );
  } catch (err) {
    log?.error(err);
  }
}

/**
 * Fire-and-forget wrapper, mirroring notifyOrderEventDetached. Conversion reporting sits off
 * the critical path of a paid order — the customer must not wait on Meta, and Meta being down
 * must not roll anything back.
 */
export function sendPurchaseEventDetached(
  orderId: string,
  client: ClientContext = {},
  log?: { info: (msg: string) => void; error: (err: unknown) => void },
): void {
  void sendPurchaseEvent(orderId, client, log).catch((err) => log?.error(err));
}

/* ───────────────────────────── upper-funnel signal events ───────────────────────────── */

/**
 * The events above Purchase in the funnel, which until now had no server copy at all.
 *
 * Meta optimises a sales campaign on the whole funnel, not just its last step. With only
 * Purchase reported server-side, every signal it learns from before the sale was a browser
 * event — the copy ad blockers and ITP suppress, and they suppress it hardest in the segments
 * most likely to convert. The optimiser was therefore fitting a biased sample.
 *
 * Anything a browser can assert about money is ignored here. `contents` carries handles and
 * quantities only, and prices are read from our own catalogue below, because /v1/events is a
 * public endpoint and a client-supplied `value` would let anyone write arbitrary revenue into
 * the pixel. Purchase deliberately does not route through this function for the same reason:
 * it is built from the committed order row in sendPurchaseEvent.
 */
export const SIGNAL_EVENTS = [
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'Search',
  'AddToWishlist',
] as const;

export type SignalEventName = (typeof SIGNAL_EVENTS)[number];

export interface SignalEventInput {
  eventName: SignalEventName;
  /** Shared with the browser copy so Meta collapses the two. Minted in packages/analytics. */
  eventId: string;
  /** Product handles and quantities. Prices are NOT taken from here. */
  contents: { id: string; quantity: number }[];
  searchString?: string | null;
  sourceUrl?: string | null;
  client: ClientContext;
}

/**
 * Cheapest active variant per handle, in paise — the same figure the storefront shows on a
 * card, so the two copies of an event agree on value.
 */
async function priceByHandle(handles: string[]): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  if (!db || !handles.length) return prices;

  const rows = await db
    .select({ handle: schema.products.handle, price: schema.variants.priceAmount })
    .from(schema.products)
    .innerJoin(schema.variants, eq(schema.variants.productId, schema.products.id))
    .where(inArray(schema.products.handle, handles));

  for (const row of rows) {
    if (!row.price || row.price <= 0) continue;
    const current = prices.get(row.handle);
    if (current === undefined || row.price < current) prices.set(row.handle, row.price);
  }
  return prices;
}

export async function sendSignalEvent(input: SignalEventInput, log?: Log): Promise<void> {
  const cfg = configured();
  if (!cfg) return;

  try {
    const { client } = input;

    /**
     * No hashed identifiers here — these events fire for anonymous browsers. fbp and fbc are
     * what make them matchable at all, and fbc in particular is the click that brought the
     * shopper in, so an event without either is worth very little to Meta and is dropped
     * rather than spending a request on it.
     */
    const userData: Record<string, unknown> = {};
    if (client.ip) userData.client_ip_address = client.ip;
    if (client.userAgent) userData.client_user_agent = client.userAgent;
    if (client.fbp) userData.fbp = client.fbp;
    if (client.fbc) userData.fbc = client.fbc;
    if (!client.fbp && !client.fbc) return;

    /**
     * Sensitive catalogue: product ids and search terms never reach Meta, whatever a (possibly
     * stale or hand-written) client sent. The client wrapper already strips them; this is the
     * copy of the rule that a client cannot skip.
     */
    if (sensitiveCatalog) {
      input = { ...input, contents: [], searchString: null };
    }

    const handles = input.contents.map((c) => c.id);
    const prices = await priceByHandle(handles);

    // An id with no matching product still reports — it just carries no price. Dropping it
    // would silently lose AddToWishlist, which sends a product UUID rather than a handle.
    const contents = input.contents.map((c) => {
      const paise = prices.get(c.id);
      return {
        id: c.id,
        quantity: c.quantity,
        ...(paise === undefined ? {} : { item_price: Math.round(paise) / 100 }),
      };
    });

    const value = input.contents.reduce((sum, c) => {
      const paise = prices.get(c.id);
      return paise === undefined ? sum : sum + paise * c.quantity;
    }, 0);

    const customData: Record<string, unknown> = {};
    if (contents.length) {
      customData.content_type = 'product';
      customData.content_ids = contents.map((c) => c.id);
      customData.contents = contents;
    }
    // Only claim a value when we actually priced something — a zero would land in Ads Manager
    // as a real ₹0 event and drag the reported value of the whole funnel down.
    if (value > 0) {
      customData.currency = 'INR';
      customData.value = Math.round(value) / 100;
    }
    if (input.eventName === 'InitiateCheckout' && input.contents.length) {
      customData.num_items = input.contents.reduce((n, c) => n + c.quantity, 0);
    }
    if (input.searchString) customData.search_string = input.searchString;

    await postEvents(
      cfg,
      [
        {
          event_name: input.eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: input.eventId,
          action_source: 'website',
          event_source_url: sourceUrlFor(input.sourceUrl || SITE_URL),
          user_data: userData,
          custom_data: customData,
        },
      ],
      input.eventName,
      log,
    );
  } catch (err) {
    log?.error(err);
  }
}

/** Fire-and-forget twin of sendPurchaseEventDetached — the shopper never waits on Meta. */
export function sendSignalEventDetached(input: SignalEventInput, log?: Log): void {
  void sendSignalEvent(input, log).catch((err) => log?.error(err));
}
