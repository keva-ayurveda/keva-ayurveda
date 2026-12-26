/**
 * Client-safe analytics helpers. One call per business event, fanned out to every sink that
 * is actually configured — GA4, the Meta Pixel and PostHog.
 *
 * Nothing here imports a vendor SDK. Each sink is read off `window` at call time, so a page
 * that never loaded a given tag drops that sink instead of throwing, and this package stays
 * dependency-free — safe to pull into a module graph that a server component also touches.
 *
 * Money crosses this boundary in PAISE, matching apps/api and lib/types.ts. Every sink is
 * handed MAJOR units, because all three read `value`/`revenue` as a decimal currency amount:
 * forwarding paise would overstate revenue by 100× in three dashboards at once.
 *
 * Event names follow PostHog's convention — snake_case, `object_action`, past tense — since
 * it's the only one of the three sinks where the names are ours to choose. GA4 and Meta get
 * their own reserved names from the mappers below.
 *
 * Privacy model (DPDP Act: analytics and ad cookies are opt-in):
 *   - Nothing is sent until the client's cookie banner calls `setConsent`. `analytics` gates
 *     GA4 and PostHog; `ads` gates the Meta Pixel and its server-side twin.
 *   - `initAnalytics({ sensitiveCatalog: true })` is for stores whose product names reveal a
 *     health condition (CATALOG_PROFILE=health). Product titles, handles, ids, list names and
 *     search terms then never leave the browser for an ad platform (Meta, GA4); ecommerce
 *     events carry value / currency / quantity only.
 *   - The raw per-vendor senders are module-private, so every event goes through the typed
 *     helpers below and the sensitive-mode mappers cannot be bypassed by a call site.
 */

type Params = Record<string, unknown>;
type Fn = (...args: unknown[]) => void;

/** The slice of posthog-js this package uses. Structural, so nothing has to import it. */
interface PostHogLike {
  capture: (event: string, properties?: Params) => void;
  identify: (distinctId: string, set?: Params) => void;
  reset: () => void;
  opt_in_capturing?: () => void;
  opt_out_capturing?: () => void;
  has_opted_in_capturing?: () => boolean;
  has_opted_out_capturing?: () => boolean;
}

/**
 * Recommended posthog-js `init` options for any storefront built on this engine. This package
 * does not load PostHog (the app does); spread these into the app's own `posthog.init` call:
 *
 *   posthog.init(key, { ...POSTHOG_PRIVACY_DEFAULTS, api_host, loaded: () => markPostHogReady() })
 *
 * - autocapture off: autocapture records the text of whatever was clicked, which on a health
 *   catalogue is the product name, i.e. the condition.
 * - session recording off and every input masked if a client turns it on later: a replay of a
 *   checkout is the customer's name, address and phone.
 * - person profiles only for identified users, so anonymous browsing does not build profiles.
 * - opted out until consent: `setConsent({ analytics: true })` opts back in (see below).
 */
export const POSTHOG_PRIVACY_DEFAULTS = {
  autocapture: false,
  disable_session_recording: true,
  session_recording: { maskAllInputs: true },
  person_profiles: 'identified_only',
  opt_out_capturing_by_default: true,
} as const;

/**
 * `POSTHOG_PRIVACY_DEFAULTS` for a store that counts visitors without cookies until they accept
 * (`initAnalytics({ posthogCookieless: true })`). With `cookieless_mode: 'on_reject'`, posthog-js
 * uses cookies after `opt_in_capturing()` and counts cookieless after `opt_out_capturing()`, which
 * `applyVendorConsent` calls for a visitor who hasn't accepted. It needs cookieless tracking
 * switched on in the PostHog project, or those events are dropped.
 */
export const POSTHOG_COOKIELESS_DEFAULTS = {
  ...POSTHOG_PRIVACY_DEFAULTS,
  cookieless_mode: 'on_reject',
} as const;

const CURRENCY = 'INR';

/** paise → rupees. Rounded first: paise are integers upstream, and float noise here would
 *  surface as ₹1,234.0000001 line items in three separate tools. */
function rupees(paise: number): number {
  return Math.round(paise) / 100;
}

function global<T>(key: 'gtag' | 'fbq' | 'posthog'): T | null {
  if (typeof window === 'undefined') return null;
  const v = (window as unknown as Record<string, unknown>)[key];
  return v ? (v as T) : null;
}

/* ────────────────────────────────────── consent ────────────────────────────────────── */

/**
 * The two purposes a cookie banner asks about. `analytics` covers GA4 and PostHog; `ads`
 * covers the Meta Pixel, its Conversions API twin, and Google's ad-storage signals.
 */
export interface ConsentState {
  analytics: boolean;
  ads: boolean;
}

/**
 * Denied by default. India's DPDP Act requires opt-in consent for analytics and advertising
 * cookies, so a storefront that never shows a banner sends nothing — the safe failure. A
 * client with another legal basis can opt out of that with `initAnalytics({ defaultConsent })`.
 *
 * Deliberately NOT persisted: persistence is the banner's job (it owns the storage key and the
 * consent record), and on every page load it replays the stored choice through `setConsent`.
 */
let consent: ConsentState = { analytics: false, ads: false };

/** Product names / handles / search terms reveal a medical condition. See initAnalytics. */
let sensitiveCatalog = false;

/** PostHog counts without cookies until the visitor accepts. See initAnalytics. */
let posthogCookieless = false;

/** Pathnames on which no Meta Pixel event fires at all (Pixel sends the page URL with every event). */
let pixelExcludePaths: RegExp[] = [];

/** Google Consent Mode v2 signals for a consent state. */
function googleConsent(c: ConsentState): Record<string, 'granted' | 'denied'> {
  const v = (b: boolean) => (b ? 'granted' : 'denied');
  return {
    analytics_storage: v(c.analytics),
    ad_storage: v(c.ads),
    ad_user_data: v(c.ads),
    ad_personalization: v(c.ads),
  };
}

/**
 * Inline `<script>` body that sets Google Consent Mode v2 defaults. Consent Mode only works if
 * the default is queued BEFORE gtag.js runs its config, which a React effect never is — so the
 * app renders this in <head> ahead of the gtag tag (next/script `beforeInteractive`, or a raw
 * <script dangerouslySetInnerHTML>). Pass the same `defaultConsent` given to initAnalytics.
 */
export function consentModeDefaultsScript(defaultConsent: 'granted' | 'denied' = 'denied'): string {
  const granted = defaultConsent === 'granted';
  const state = JSON.stringify(googleConsent({ analytics: granted, ads: granted }));
  return (
    'window.dataLayer=window.dataLayer||[];' +
    'function gtag(){dataLayer.push(arguments);}' +
    `gtag('consent','default',Object.assign(${state},{wait_for_update:500}));`
  );
}

export interface AnalyticsOptions {
  /**
   * Starting consent before the banner has answered. Default 'denied'. Use 'granted' ONLY when
   * the client has a documented legal basis that does not need opt-in (and never for a health
   * catalogue) — it is an escape hatch, not a convenience.
   */
  defaultConsent?: 'granted' | 'denied' | ConsentState;
  /**
   * True for catalogues whose product names reveal a health condition (CATALOG_PROFILE=health).
   * Meta gets value, currency and quantity only (no Search event at all); GA4 additionally
   * loses item lists, list names and search terms; PostHog loses product titles, handles and
   * ids. The server-side twin reports the site origin rather than the page URL.
   */
  sensitiveCatalog?: boolean;
  /**
   * Pathnames where no Meta Pixel event fires, browser or server copy — e.g. a condition page
   * or search: [/^\/conditions\//, /^\/search/]. The Pixel attaches the full page URL to
   * every event, so stripping parameters is not enough on a page whose URL names a condition.
   */
  pixelExcludePaths?: RegExp[];
  /**
   * Count PostHog events without cookies until the visitor accepts analytics, and after they
   * decline. The app's loader must init posthog-js with `POSTHOG_COOKIELESS_DEFAULTS`, and the
   * PostHog project must have cookieless tracking switched on (Settings → Web analytics).
   *
   * Before consent, PostHog stores nothing on the device and identifies the visitor only by a
   * daily server-side hash, so pageviews and same-day funnels still work while cross-visit
   * journeys and `identifyUser` wait for consent. GA4 and the Meta Pixel are unaffected and
   * stay fully opt-in.
   */
  posthogCookieless?: boolean;
}

/**
 * Call once on the client, before the first event (e.g. at the top of the root layout's client
 * provider). Safe to call again; later calls replace the options.
 */
export function initAnalytics(opts: AnalyticsOptions = {}): void {
  sensitiveCatalog = opts.sensitiveCatalog ?? false;
  posthogCookieless = opts.posthogCookieless ?? false;
  pixelExcludePaths = opts.pixelExcludePaths ?? [];
  const d = opts.defaultConsent ?? 'denied';
  consent = typeof d === 'string' ? { analytics: d === 'granted', ads: d === 'granted' } : { ...d };
  // A fallback for apps that did not render consentModeDefaultsScript: late, but better than a
  // gtag that never heard a default at all.
  global<Fn>('gtag')?.('consent', 'default', googleConsent(consent));
  applyVendorConsent();
}

/**
 * The cookie banner's one call: on the shopper's choice, and on every page load with the stored
 * choice. Omitted keys keep their current value.
 */
export function setConsent(next: Partial<ConsentState>): void {
  consent = { ...consent, ...next };
  global<Fn>('gtag')?.('consent', 'update', googleConsent(consent));
  if (!consent.ads) {
    // Anything queued for a pixel that has not loaded yet was raised under a consent that has
    // just been withdrawn.
    pixelQueue.length = 0;
    stopWaiting();
  }
  if (!consent.analytics && !posthogCookieless) posthogQueue.length = 0;
  applyVendorConsent();
}

export function getConsent(): ConsentState {
  return { ...consent };
}

/** Tell the vendor SDKs themselves, so their own automatic calls (PageView, $pageview) stop too. */
function applyVendorConsent(): void {
  global<Fn>('fbq')?.('consent', consent.ads ? 'grant' : 'revoke');
  applyPostHogConsent();
}

/**
 * Tell posthog-js the current analytics choice. Only on a change: `opt_in_capturing()` sends a
 * `$opt_in` event, and the banner replays the stored choice on every page load. With
 * `cookieless_mode: 'on_reject'` (POSTHOG_COOKIELESS_DEFAULTS), opting out does not stop PostHog:
 * it switches it to counting without cookies.
 *
 * The loader calls this before sending its first queued `$pageview`, so that pageview already
 * goes out under the visitor's choice.
 */
export function applyPostHogConsent(): void {
  const ph = global<PostHogLike>('posthog');
  if (!ph) return;
  if (consent.analytics) {
    if (!ph.has_opted_in_capturing?.()) ph.opt_in_capturing?.();
  } else if (!ph.has_opted_out_capturing?.()) {
    ph.opt_out_capturing?.();
  }
}

/** @deprecated Use setConsent({ analytics: true, ads: true }). */
export function grantAnalyticsConsent(): void {
  setConsent({ analytics: true, ads: true });
}
/** @deprecated Use setConsent({ analytics: false, ads: false }). */
export function denyAnalyticsConsent(): void {
  setConsent({ analytics: false, ads: false });
}
/** @deprecated Use getConsent().analytics. */
export function hasAnalyticsConsent(): boolean {
  return consent.analytics;
}

/**
 * Whether a Meta Pixel event may fire on this page right now. The app's pixel loader should
 * check this before its own `fbq('track', 'PageView')`, which does not pass through here.
 */
export function isPixelAllowed(): boolean {
  if (!consent.ads || typeof window === 'undefined') return false;
  const path = window.location.pathname;
  return !pixelExcludePaths.some((re) => re.test(path));
}

function trackGA4(event: string, params: Params = {}): void {
  if (!consent.analytics) return;
  global<Fn>('gtag')?.('event', event, params);
}

/**
 * Calls that arrive before the pixel exists are buffered, not dropped.
 *
 * The tag loads with next/script's `afterInteractive`, which resolves *after* React has
 * hydrated and run its effects — and the effects are where ViewContent (product page) and
 * the first PageView fire. Reading `window.fbq` and no-oping when it is missing therefore
 * lost the single most valuable event on the site on every cold load, silently, with the
 * tag itself looking perfectly healthy in Events Manager.
 *
 * Bounded on purpose: on a preview host, or with the tag blocked by an ad blocker, `fbq`
 * never appears, so the buffer is discarded after a grace period instead of growing and
 * holding a timer open for the life of the session.
 */
const pixelQueue: [string, Params, string][] = [];
let pixelWaiter: ReturnType<typeof setInterval> | null = null;

function stopWaiting(): void {
  if (pixelWaiter) clearInterval(pixelWaiter);
  pixelWaiter = null;
}

/* ────────────────────────────── the server-side twin ────────────────────────────── */

/**
 * Sink for the server-side copy of a pixel event, registered by the app at startup.
 *
 * The browser copy is the one that goes missing — ad blockers drop connect.facebook.net
 * outright, ITP caps the cookies it needs, and the loss is concentrated in exactly the
 * segments that convert. Purchase already has a server twin sent from apps/api; everything
 * above it in the funnel did not, which left Meta optimising a sales campaign on a signal
 * set where only the final step was reliable.
 *
 * This package stays transport-free: it neither knows the API's base URL nor imports a
 * client. The app registers a sink and owns the request. A sink that throws must not take
 * the browser copy down with it, so the call is guarded at the call site.
 *
 * `body` is the ready-made POST body for apps/api's /v1/events — consent flag, sensitive-mode
 * stripping and Meta cookies already applied — or null for an event that endpoint does not
 * accept (Purchase, PageView). A sink should POST `body` verbatim rather than rebuild it from
 * `params`, so the consent signal the API requires can never be forgotten:
 *
 *   setPixelServerSink((_e, _p, _id, body) => {
 *     if (body) void fetch(`${API}/v1/events`, { method: 'POST', keepalive: true, credentials: 'omit',
 *       headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
 *   });
 */
export interface ServerEventBody {
  event: string;
  eventId: string;
  contents: { id: string; quantity: number }[];
  searchString?: string;
  sourceUrl?: string;
  fbp?: string;
  fbc?: string;
  /** apps/api drops any event without `ads: true` — DPDP opt-in applies to the server copy too. */
  consent: { ads: boolean };
}

export type PixelServerSink = (
  event: string,
  params: Params,
  eventId: string,
  body: ServerEventBody | null,
) => void;

let serverSink: PixelServerSink | null = null;

/** Register (or clear, with `null`) the server-side sink. */
export function setPixelServerSink(sink: PixelServerSink | null): void {
  serverSink = sink;
}

/**
 * Meta collapses two copies of one event into a single conversion when they share
 * `event_id` AND `event_name`. Purchase supplies its own — the order number, matched
 * verbatim by apps/api/src/lib/meta-capi.ts. Everything else needs an id minted here, so
 * that the copy handed to the sink and the copy handed to `fbq` carry the same one.
 *
 * `randomUUID` needs a secure context; the fallback is not cryptographic and does not need
 * to be, since this value only has to be unique within one pixel's dedup window.
 */
function newEventId(): string {
  const uuid = globalThis.crypto?.randomUUID;
  if (typeof uuid === 'function') return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * `eventId` is Meta's deduplication key. The same conversion is reported twice on purpose —
 * once from the browser here, once from apps/api over the Conversions API — because the
 * browser copy is the one ad blockers and ITP suppress, and the server copy is the one that
 * always lands. Meta collapses the pair into a single conversion when, and only when, both
 * carry the same `event_id` AND the same `event_name`.
 *
 * Get this wrong and the failure is expensive in the direction that looks like success:
 * revenue doubles in Ads Manager and the optimiser learns from conversions that never
 * happened. Purchase uses the order number — see ecommerce.orderPlaced, and its twin in
 * apps/api/src/lib/meta-capi.ts, which must stay in step. Every other event is minted an id
 * by `newEventId` above, shared between the browser copy and the sink's copy.
 */
function emit(fbq: Fn, event: string, params: Params, eventId?: string): void {
  if (eventId) fbq('track', event, params, { eventID: eventId });
  else fbq('track', event, params);
}

/** Must match SIGNAL_EVENTS in apps/api/src/lib/meta-capi.ts; anything else the API 204s unread. */
const SERVER_COPIED = new Set(['ViewContent', 'AddToCart', 'InitiateCheckout', 'Search', 'AddToWishlist']);

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
}

/**
 * The /v1/events body for a pixel event. Built from the already-mapped pixel params, so in
 * sensitive mode there are no contents or search string to leak; the URL is cut to the origin
 * for the same reason (apps/api does both again on its side — this copy just never sends them).
 */
function serverEventBody(event: string, params: Params, eventId: string): ServerEventBody | null {
  if (!SERVER_COPIED.has(event)) return null;

  const contents: { id: string; quantity: number }[] = [];
  if (Array.isArray(params.contents)) {
    for (const c of params.contents as { id?: unknown; quantity?: unknown }[]) {
      const q = Number(c.quantity);
      if (typeof c.id === 'string' && c.id) contents.push({ id: c.id, quantity: q > 0 ? Math.floor(q) : 1 });
    }
  } else if (Array.isArray(params.content_ids)) {
    for (const id of params.content_ids) if (typeof id === 'string' && id) contents.push({ id, quantity: 1 });
  }

  // `_fbc` is only written by the pixel once it loads; a click id still in the URL is the same
  // signal in Meta's documented fbc format, so an ad-blocked first page view keeps its click.
  const fbp = readCookie('_fbp');
  let fbc = readCookie('_fbc');
  if (!fbc) {
    const fbclid = new URLSearchParams(window.location.search).get('fbclid');
    if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
  }

  return {
    event,
    eventId,
    contents,
    ...(typeof params.search_string === 'string' ? { searchString: params.search_string } : {}),
    sourceUrl: sensitiveCatalog ? window.location.origin : window.location.href,
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
    consent: { ads: consent.ads },
  };
}

function trackPixel(event: string, params: Params = {}, eventId?: string): void {
  // Ads consent, and not on a page whose URL itself is sensitive (both copies, see isPixelAllowed).
  if (!isPixelAllowed()) return;

  const id = eventId ?? newEventId();

  /**
   * Dispatched before the browser copy and never buffered behind it. The whole value of the
   * server twin is that it lands when the browser copy cannot — gating it on `fbq` existing
   * would tie it to the failure it exists to cover.
   */
  if (serverSink) {
    try {
      serverSink(event, params, id, serverEventBody(event, params, id));
    } catch {
      // A broken sink is a reporting problem, not a reason to lose the browser copy too.
    }
  }

  const fbq = global<Fn>('fbq');
  if (fbq) {
    emit(fbq, event, params, id);
    return;
  }

  pixelQueue.push([event, params, id]);
  if (pixelWaiter) return;

  const startedAt = Date.now();
  pixelWaiter = setInterval(() => {
    const ready = global<Fn>('fbq');
    if (ready) {
      // Consent was granted when these were queued; tell the freshly loaded pixel so before it
      // sends them (a loader that starts it revoked would otherwise hold them back).
      if (consent.ads) ready('consent', 'grant');
      while (pixelQueue.length) {
        const [queuedEvent, queuedParams, queuedId] = pixelQueue.shift()!;
        emit(ready, queuedEvent, queuedParams, queuedId);
      }
      stopWaiting();
      return;
    }
    // ~10s. Long enough for a slow tag on a phone, short enough not to linger.
    if (Date.now() - startedAt > 10_000) {
      pixelQueue.length = 0;
      stopWaiting();
    }
  }, 150);
}

/**
 * Events raised before posthog-js exists are buffered, not dropped.
 *
 * The storefront loads posthog-js when the browser is idle, so on a cold load every effect that
 * fires at mount — product_viewed, product_list_viewed, cart_viewed, checkout_started — runs
 * before `window.posthog.capture` is callable. The buffer is drained by the loader the moment
 * the SDK is ready (`markPostHogReady`) and discarded when the loader decides PostHog will never
 * run on this page (`markPostHogUnavailable`: wrong host, no key).
 *
 * There is deliberately no time limit. An earlier version gave up after 15s, which lost the
 * landing product_viewed on slow phones and in tabs opened in the background (where timers are
 * throttled to once a minute, so the very first tick was already past the limit) — exactly the
 * Instagram and ad traffic that lands straight on a product page. The cap on length is what
 * bounds memory instead.
 */
const posthogQueue: [string, Params][] = [];
let posthogUnavailable = false;

function sendToPostHog(event: string, params: Params): void {
  if (posthogUnavailable) return;
  const ph = global<PostHogLike>('posthog');
  // Guard the method, not just the object: `window.posthog` is present from the moment the
  // module is imported, but `capture` only becomes callable once init() has run.
  if (typeof ph?.capture === 'function') {
    ph.capture(event, params);
    return;
  }
  if (posthogQueue.length < 100) posthogQueue.push([event, params]);
}

/** Called by the loader once posthog-js is initialised: sends everything raised before then. */
export function markPostHogReady(): void {
  posthogUnavailable = false;
  // POSTHOG_PRIVACY_DEFAULTS starts the SDK opted out; a banner answered before it loaded
  // could not reach it, so apply the current choice now.
  applyVendorConsent();
  while (posthogQueue.length) {
    const [event, params] = posthogQueue.shift()!;
    sendToPostHog(event, params);
  }
}

/** Called by the loader when PostHog will not run on this page, so nothing is held for it. */
export function markPostHogUnavailable(): void {
  posthogUnavailable = true;
  posthogQueue.length = 0;
}

function trackPostHog(event: string, params: Params = {}): void {
  if (!consent.analytics && !posthogCookieless) return;
  if (typeof window === 'undefined') return;
  /**
   * Deferred by one task so the route's own `$pageview` is captured first.
   *
   * React runs a commit's effects child-first, so a page's mount effect (product_viewed on a
   * product page) ran before the layout's pageview effect and reached PostHog a few
   * milliseconds earlier. Funnels are ordered by timestamp, so "Landed → Viewed product" then
   * counted every shopper who landed straight on a product page as dropping off at step one.
   * Both effects run in the same synchronous pass; a zero-delay timeout lands after all of them.
   */
  setTimeout(() => sendToPostHog(event, params), 0);
}

/* ─────────────────────────── the shape events are described in ─────────────────────────── */

export interface TrackedItem {
  /** products.id. Null for the offline fallback rows, which have no DB row behind them. */
  id?: string | null;
  handle: string;
  title: string;
  /** Unit price, in paise. */
  priceAmount: number;
  quantity?: number;
  /** "M / Grey / Cotton" — whatever the shopper actually chose. */
  variant?: string | null;
  /** 1-based position in a list, for list-performance reporting. */
  position?: number;
}

const qty = (i: TrackedItem) => i.quantity ?? 1;
const lineValue = (i: TrackedItem) => i.priceAmount * qty(i);
const sumValue = (items: TrackedItem[]) => items.reduce((n, i) => n + lineValue(i), 0);

/* ─────────────────────────────── per-sink property mappers ─────────────────────────────── */

/**
 * The identifier every ad/analytics platform keys a product on.
 *
 * The handle, always — never products.id, even where one is available. A cart line is
 * serialised by the API without a product id, so events raised from the cart can only ever
 * report the handle; a PDP has the UUID and would otherwise report that. The same product
 * would then arrive under two different ids, and Meta stitches ViewContent → AddToCart →
 * Purchase by content_ids: the funnel would show views that never convert and adds that came
 * from nowhere, and a catalogue feed could match at most one of the two. The UUID is still
 * sent to PostHog as its own property, where it is a filterable attribute rather than a join
 * key. If a catalogue feed is ever published it must key on the handle to match these events.
 */
const productKey = (i: TrackedItem) => i.handle;

/**
 * GA4 reads a repeated `items` array with its own reserved key names.
 *
 * Sensitive catalogue: no `items` at all. GA4 discards an item without item_id or item_name,
 * so an anonymised array would be dropped anyway — the event keeps value and currency.
 */
function ga4Items(items: TrackedItem[]): Params {
  if (sensitiveCatalog) return {};
  return { items: ga4ItemList(items) };
}

function ga4ItemList(items: TrackedItem[]): Params[] {
  return items.map((i) => ({
    item_id: productKey(i),
    item_name: i.title,
    price: rupees(i.priceAmount),
    quantity: qty(i),
    ...(i.variant ? { item_variant: i.variant } : {}),
    ...(i.position ? { index: i.position } : {}),
  }));
}

/**
 * Meta wants `contents` + `content_ids`, and prices as unit price in major units.
 *
 * Sensitive catalogue: a handle like "diabetes-care-churna" sent to an ad platform is a health
 * disclosure tied to an ad profile, so Meta gets the quantity and nothing that names a product.
 */
function pixelContents(items: TrackedItem[]): Params {
  if (sensitiveCatalog) return { num_items: items.reduce((n, i) => n + qty(i), 0) };
  return {
    content_type: 'product',
    content_ids: items.map(productKey),
    contents: items.map((i) => ({
      id: productKey(i),
      quantity: qty(i),
      item_price: rupees(i.priceAmount),
    })),
  };
}

/**
 * PostHog is queried by filtering and breaking down on flat properties, so a single-product
 * event gets scalars rather than a one-element array nobody can group by.
 */
function posthogItem(i: TrackedItem): Params {
  if (sensitiveCatalog) {
    return {
      price: rupees(i.priceAmount),
      quantity: qty(i),
      line_value: rupees(lineValue(i)),
      currency: CURRENCY,
    };
  }
  return {
    product_id: i.id ?? null,
    product_handle: i.handle,
    product_title: i.title,
    variant: i.variant ?? null,
    price: rupees(i.priceAmount),
    quantity: qty(i),
    line_value: rupees(lineValue(i)),
    currency: CURRENCY,
  };
}

/** Multi-item events keep the handles as an array — filterable in PostHog — plus a total. */
function posthogItems(items: TrackedItem[]): Params {
  return {
    item_count: items.reduce((n, i) => n + qty(i), 0),
    line_count: items.length,
    ...(sensitiveCatalog
      ? {}
      : { product_handles: items.map((i) => i.handle), product_titles: items.map((i) => i.title) }),
    value: rupees(sumValue(items)),
    currency: CURRENCY,
  };
}

/* ────────────────────────────────── e-commerce funnel ────────────────────────────────── */

export const ecommerce = {
  /** A grid of products came into view: a collection, search results, or the home rail. */
  productListViewed(p: { listName: string; listId?: string; items: TrackedItem[] }): void {
    // A collection name ("Diabetes care") is as revealing as a product title, so GA4 — linked to
    // Google's ad graph — gets neither in sensitive mode, and neither does PostHog (04 §10 bars
    // health properties there too). The event itself, with counts, still reaches both.
    trackGA4('view_item_list', {
      ...(sensitiveCatalog ? {} : { item_list_name: p.listName, item_list_id: p.listId ?? p.listName }),
      ...ga4Items(p.items),
    });
    trackPostHog('product_list_viewed', {
      ...(sensitiveCatalog ? {} : { list_name: p.listName, list_id: p.listId ?? p.listName }),
      ...posthogItems(p.items),
    });
  },

  productViewed(item: TrackedItem): void {
    trackGA4('view_item', { currency: CURRENCY, value: rupees(item.priceAmount), ...ga4Items([item]) });
    trackPixel('ViewContent', {
      currency: CURRENCY,
      value: rupees(item.priceAmount),
      ...pixelContents([item]),
    });
    trackPostHog('product_viewed', posthogItem(item));
  },

  /** `source` separates a considered PDP add from a one-tap add on a card. */
  productAddedToCart(item: TrackedItem, source: 'pdp' | 'quick_add' | 'cart'): void {
    trackGA4('add_to_cart', { currency: CURRENCY, value: rupees(lineValue(item)), ...ga4Items([item]) });
    trackPixel('AddToCart', {
      currency: CURRENCY,
      value: rupees(lineValue(item)),
      ...pixelContents([item]),
    });
    trackPostHog('product_added_to_cart', { ...posthogItem(item), source });
  },

  productRemovedFromCart(item: TrackedItem, source: string): void {
    trackGA4('remove_from_cart', { currency: CURRENCY, value: rupees(lineValue(item)), ...ga4Items([item]) });
    trackPostHog('product_removed_from_cart', { ...posthogItem(item), source });
  },

  /** Stepper movement that isn't a straight add or remove — the ± controls in the drawer. */
  cartQuantityChanged(item: TrackedItem, p: { from: number; to: number; source: string }): void {
    trackPostHog('cart_quantity_changed', {
      ...posthogItem(item),
      quantity_from: p.from,
      quantity_to: p.to,
      direction: p.to > p.from ? 'increase' : 'decrease',
      source: p.source,
    });
  },

  cartViewed(p: { items: TrackedItem[]; surface: 'drawer' | 'page' }): void {
    trackGA4('view_cart', { currency: CURRENCY, value: rupees(sumValue(p.items)), ...ga4Items(p.items) });
    trackPostHog('cart_viewed', { surface: p.surface, ...posthogItems(p.items) });
  },

  checkoutStarted(p: { items: TrackedItem[]; totalAmount: number }): void {
    trackGA4('begin_checkout', {
      currency: CURRENCY,
      value: rupees(p.totalAmount),
      ...ga4Items(p.items),
    });
    trackPixel('InitiateCheckout', {
      currency: CURRENCY,
      value: rupees(p.totalAmount),
      num_items: p.items.reduce((n, i) => n + qty(i), 0),
      ...pixelContents(p.items),
    });
    trackPostHog('checkout_started', {
      ...posthogItems(p.items),
      value: rupees(p.totalAmount),
    });
  },

  /**
   * The order did not go through. PostHog-only on purpose: GA4 and Meta model the funnel as
   * successes, and a failure pushed into either shows up as a phantom conversion step. The
   * `reason` is the API's own error code, so a spike is traceable to one branch of checkout.
   */
  checkoutFailed(p: { reason: string; paymentMethod: string; totalAmount?: number; stage: 'create' | 'payment' }): void {
    trackPostHog('checkout_failed', {
      reason: p.reason,
      payment_method: p.paymentMethod,
      stage: p.stage,
      ...(p.totalAmount === undefined ? {} : { value: rupees(p.totalAmount), currency: CURRENCY }),
    });
  },

  /**
   * A checkout section became complete. Fired once per section per visit by the checkout page,
   * so the drop-off between "opened checkout" and "paid" can be read step by step instead of
   * as one opaque gap. PostHog-only: GA4 and Meta model the funnel as successes.
   */
  checkoutStepCompleted(p: {
    /** `details` fires once contact, address and a serviceable PIN are all complete, in any order. */
    step: 'contact' | 'address' | 'shipping' | 'details';
    totalAmount?: number;
    items?: TrackedItem[];
  }): void {
    // GA4's recommended funnel has a shipping step between begin_checkout and purchase. The
    // PIN being serviceable is the moment the shopper's delivery details are accepted, so that
    // is where it fires. Contact and address have no GA4 equivalent and stay PostHog-only.
    if (p.step === 'shipping' && p.items?.length) {
      trackGA4('add_shipping_info', {
        currency: CURRENCY,
        value: rupees(p.totalAmount ?? sumValue(p.items)),
        ...ga4Items(p.items),
      });
    }
    trackPostHog('checkout_step_completed', {
      step: p.step,
      ...(p.totalAmount === undefined ? {} : { value: rupees(p.totalAmount), currency: CURRENCY }),
    });
  },

  /** Pay pressed with fields missing or malformed. `fields` names which, never what was typed. */
  checkoutValidationFailed(p: { fields: string[]; paymentMethod: string }): void {
    trackPostHog('checkout_validation_failed', {
      fields: p.fields,
      field_count: p.fields.length,
      payment_method: p.paymentMethod,
    });
  },

  paymentMethodSelected(p: { method: string; totalAmount?: number }): void {
    trackPostHog('payment_method_selected', {
      payment_method: p.method,
      ...(p.totalAmount === undefined ? {} : { value: rupees(p.totalAmount), currency: CURRENCY }),
    });
  },

  pincodeChecked(p: { serviceable: boolean | null; codAvailable: boolean | null; error?: boolean }): void {
    trackPostHog('pincode_checked', {
      serviceable: p.serviceable,
      cod_available: p.codAvailable,
      lookup_failed: p.error ?? false,
    });
  },

  /** A discount code was tried. `reason` is the API's own message when it was refused. */
  couponResult(p: { applied: boolean; code: string; reason?: string }): void {
    trackPostHog(p.applied ? 'coupon_applied' : 'coupon_failed', {
      coupon_code: p.code.toUpperCase(),
      ...(p.reason ? { reason: p.reason } : {}),
    });
  },

  /** The order row exists and the payment window (or COD confirmation) is about to open. */
  paymentInitiated(p: {
    orderNumber: string;
    paymentMethod: string;
    amount: number;
    items?: TrackedItem[];
    discountCode?: string | null;
  }): void {
    // add_payment_info is GA4's "payment step reached" event. Fired here rather than when the
    // radio changes, because prepaid is pre-selected and a change-based event would fire for
    // shoppers who never chose anything.
    if (p.items?.length) {
      trackGA4('add_payment_info', {
        currency: CURRENCY,
        value: rupees(p.amount),
        payment_type: p.paymentMethod,
        ...(p.discountCode ? { coupon: p.discountCode } : {}),
        ...ga4Items(p.items),
      });
    }
    trackPostHog('payment_initiated', {
      order_number: p.orderNumber,
      payment_method: p.paymentMethod,
      value: rupees(p.amount),
      currency: CURRENCY,
    });
  },

  /** The gateway reported success to the browser. The server's `order_confirmed` is the truth. */
  paymentSucceeded(p: { orderNumber: string; paymentMethod: string }): void {
    trackPostHog('payment_succeeded', {
      order_number: p.orderNumber,
      payment_method: p.paymentMethod,
    });
  },

  /** The gateway declined the attempt. Codes and descriptions are the gateway's, not the customer's. */
  paymentFailed(p: {
    orderNumber: string;
    paymentMethod: string;
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  }): void {
    trackPostHog('payment_failed', {
      order_number: p.orderNumber,
      payment_method: p.paymentMethod,
      error_code: p.code ?? null,
      error_description: p.description ?? null,
      error_source: p.source ?? null,
      error_step: p.step ?? null,
      error_reason: p.reason ?? null,
    });
  },

  /** A sold-out variant stopped an add to cart, or the cart refused it. Demand you can't serve. */
  outOfStockBlocked(p: { handle?: string; variantId?: string; where: 'add_to_cart' | 'checkout' | 'cart' }): void {
    trackPostHog('out_of_stock_blocked', {
      product_handle: sensitiveCatalog ? null : (p.handle ?? null),
      variant_id: p.variantId ?? null,
      where: p.where,
    });
  },

  orderPlaced(p: {
    orderNumber: string;
    items: TrackedItem[];
    totalAmount: number;
    shippingAmount?: number;
    taxAmount?: number;
    discountAmount?: number;
    discountCode?: string | null;
    paymentMethod: string;
  }): void {
    trackGA4('purchase', {
      transaction_id: p.orderNumber,
      currency: CURRENCY,
      value: rupees(p.totalAmount),
      ...(p.shippingAmount === undefined ? {} : { shipping: rupees(p.shippingAmount) }),
      ...(p.taxAmount === undefined ? {} : { tax: rupees(p.taxAmount) }),
      ...(p.discountCode ? { coupon: p.discountCode } : {}),
      ...ga4Items(p.items),
    });
    // The order number is the deduplication key against the Conversions API copy of this
    // same purchase, sent from apps/api/src/lib/meta-capi.ts. Both sides must keep using it
    // verbatim — any transformation on either side and Meta counts the order twice.
    trackPixel(
      'Purchase',
      {
        currency: CURRENCY,
        value: rupees(p.totalAmount),
        ...pixelContents(p.items),
      },
      p.orderNumber,
    );
    trackPostHog('order_placed', {
      order_number: p.orderNumber,
      payment_method: p.paymentMethod,
      ...posthogItems(p.items),
      // posthogItems' `value` is the sum of the lines; the order total is the one that has
      // shipping, tax and discounts in it, so it wins.
      value: rupees(p.totalAmount),
      ...(p.shippingAmount === undefined ? {} : { shipping: rupees(p.shippingAmount) }),
      ...(p.taxAmount === undefined ? {} : { tax: rupees(p.taxAmount) }),
      ...(p.discountAmount === undefined ? {} : { discount: rupees(p.discountAmount) }),
      discount_code: p.discountCode ?? null,
    });
  },
};

/* ──────────────────────────── engagement, outside the funnel ──────────────────────────── */

/** Shared shape of the service_payment_* events: the fee crosses in paise and leaves in rupees, like every value. */
function servicePaymentProps(p: { service: string; form: string; value?: number }): Params {
  return {
    service: p.service,
    form: p.form,
    ...(p.value === undefined ? {} : { value: rupees(p.value), currency: CURRENCY }),
  };
}

export const engagement = {
  /** Fired where the shopper types, so a search that returns nothing is still recorded. */
  searchSubmitted(p: { query: string; source: 'header' | 'url' }): void {
    // On a sensitive catalogue a search term is a symptom or a condition. GA4 still counts the
    // search but never sees the words; Meta gets no Search event at all, because an empty one
    // would still say "searched on this page" with the query sitting in the page URL. PostHog
    // gets the event without the words too: the security plan (04 §10) bars health properties
    // from PostHog, and a query on a health catalogue is one. Zero-result counts still work.
    trackGA4('search', sensitiveCatalog ? {} : { search_term: p.query });
    // Meta's Search is one of its standard events: it feeds intent-based audiences, and a
    // shopper who searched is a materially warmer retargeting signal than one who only browsed.
    if (!sensitiveCatalog) trackPixel('Search', { search_string: p.query });
    trackPostHog('search_submitted', { ...(sensitiveCatalog ? {} : { query: p.query }), source: p.source });
  },

  searchResultsViewed(p: { query: string; resultCount: number }): void {
    trackPostHog('search_results_viewed', {
      ...(sensitiveCatalog ? {} : { query: p.query }),
      result_count: p.resultCount,
      // The single most actionable search metric: what people want that we don't sell.
      has_results: p.resultCount > 0,
    });
  },

  wishlistToggled(p: { productId: string; saved: boolean; source: string }): void {
    if (p.saved) {
      trackPixel('AddToWishlist', sensitiveCatalog ? {} : { content_ids: [p.productId], content_type: 'product' });
    }
    trackPostHog(p.saved ? 'wishlist_item_added' : 'wishlist_item_removed', {
      ...(sensitiveCatalog ? {} : { product_id: p.productId }),
      source: p.source,
    });
  },

  /** Apparel-specific: sizing doubt is the biggest silent drop-off on a PDP. */
  sizeGuideOpened(p: { productHandle: string; fit: string }): void {
    trackPostHog('size_guide_opened', {
      ...(sensitiveCatalog ? {} : { product_handle: p.productHandle }),
      fit: p.fit,
    });
  },

  newsletterSignup(p: { source: string }): void {
    trackPostHog('newsletter_signup_submitted', { source: p.source });
  },

  /** Sign-in funnel: code requested → code verified → signed in. Failures carry a short reason. */
  authCodeRequested(p: { method: 'email_otp' | 'phone_otp' | 'google'; resend?: boolean; channel?: 'sms' }): void {
    trackPostHog('auth_code_requested', { method: p.method, resend: p.resend ?? false, ...(p.channel ? { channel: p.channel } : {}) });
  },

  authFailed(p: { method: 'email_otp' | 'phone_otp' | 'google'; stage: 'send' | 'verify' | 'oauth'; reason: string }): void {
    trackPostHog('auth_failed', { method: p.method, stage: p.stage, reason: p.reason });
  },

  /**
   * A tap on a WhatsApp, phone or email link: for a clinic or a store that sells on chat, often
   * the conversion itself. `placement` says where on the page it sat (header, footer, a section).
   * PostHog only: the link's target (a phone number, a pre-filled message) is never sent.
   */
  contactClicked(p: { channel: 'whatsapp' | 'phone' | 'email'; placement: string }): void {
    trackPostHog('contact_clicked', { channel: p.channel, placement: p.placement });
  },

  /**
   * Appointment funnel: form opened → first field touched → request sent. What the visitor types
   * (name, phone, the condition they want treated) never leaves the browser; only the clinic
   * location and how the request went out do.
   */
  appointmentFormOpened(p: { placement: string; form?: string }): void {
    trackPostHog('appointment_form_opened', { placement: p.placement, ...(p.form ? { form: p.form } : {}) });
  },

  appointmentFormStarted(p: { form: string }): void {
    trackPostHog('appointment_form_started', { form: p.form });
  },

  /** `via: 'website'` = saved to Appointments; `'whatsapp'` = handed to WhatsApp pre-filled. */
  appointmentRequested(p: { via: 'website' | 'whatsapp'; form: string; location?: string }): void {
    trackGA4('generate_lead', { method: p.via });
    trackPixel('Lead', {});
    trackPostHog('appointment_requested', { via: p.via, form: p.form, ...(p.location ? { location: p.location.slice(0, 80) } : {}) });
  },

  appointmentRequestFailed(p: { reason: 'invalid' | 'unavailable'; form: string }): void {
    trackPostHog('appointment_request_failed', { reason: p.reason, form: p.form });
  },

  /**
   * Paying a fee for a service (a consultation, a course, a workshop) rather than for cart lines: one event per
   * stage, so "payment window opened" to "paid" is a funnel step. `value` is in paise. PostHog only: a fee is not
   * a shop purchase and must not land in GA4's or Meta's purchase totals.
   */
  servicePaymentStarted(p: { service: string; form: string; value?: number }): void {
    trackPostHog('service_payment_started', servicePaymentProps(p));
  },

  /** The gateway reported a payment. `verified: false` = the server has not confirmed it yet (its webhook will). */
  servicePaymentSucceeded(p: { service: string; form: string; value?: number; verified: boolean }): void {
    trackPostHog('service_payment_succeeded', { ...servicePaymentProps(p), verified: p.verified });
  },

  servicePaymentFailed(p: {
    service: string;
    form: string;
    reason: 'declined' | 'dismissed' | 'unavailable' | 'create_failed' | 'verify_failed';
    value?: number;
  }): void {
    trackPostHog('service_payment_failed', { ...servicePaymentProps(p), reason: p.reason });
  },

  /** Payment was on offer and did not happen: the visitor chose to pay later, or it was off or already made. */
  servicePaymentSkipped(p: {
    service: string;
    form: string;
    reason: 'pay_later' | 'payment_off' | 'payment_unavailable' | 'already_paid';
  }): void {
    trackPostHog('service_payment_skipped', { service: p.service, form: p.form, reason: p.reason });
  },

  /**
   * Any other form (a franchise application, a course enrolment dialog, a callback request): opened → first field
   * touched → sent or failed. `lead: true` on a submission also counts it as a GA4 / Meta lead. Nothing typed into
   * the form is ever a property.
   */
  formOpened(p: { form: string; placement?: string }): void {
    trackPostHog('form_opened', { form: p.form, placement: p.placement ?? 'inline' });
  },

  formStarted(p: { form: string }): void {
    trackPostHog('form_started', { form: p.form });
  },

  formSubmitted(p: { form: string; lead?: boolean; via?: 'website' | 'whatsapp' }): void {
    if (p.lead) {
      trackGA4('generate_lead', { method: p.via ?? 'website' });
      trackPixel('Lead', {});
    }
    trackPostHog('form_submitted', { form: p.form, via: p.via ?? 'website', lead: p.lead ?? false });
  },

  formFailed(p: { form: string; reason: 'invalid' | 'unavailable' }): void {
    trackPostHog('form_failed', { form: p.form, reason: p.reason });
  },

  signedIn(p: { method: string; isNewUser?: boolean }): void {
    // `login` for everyone, plus `sign_up` for a first-time account, so GA4 can count new
    // customers separately. Passwordless means signing in *is* the signup for a new address.
    trackGA4('login', { method: p.method });
    if (p.isNewUser) trackGA4('sign_up', { method: p.method });
    trackPostHog('user_signed_in', { method: p.method, is_new_user: p.isNewUser ?? false });
  },
};

/* ───────────────────────────────────────── failures ───────────────────────────────────────── */

/**
 * Anything that went wrong for a shopper, in one place, under one event name — so "what is
 * breaking?" is a single breakdown by `kind` rather than a hunt across the funnel.
 *
 * PostHog-only: an error pushed to GA4 or Meta shows up as a phantom conversion step. Values
 * are codes and short messages, never request bodies or anything the customer typed.
 */
export const failures = {
  /** An API call the storefront made came back non-2xx, or never came back. */
  apiRequestFailed(p: { path: string; method: string; status: number; code?: string | null; durationMs?: number }): void {
    trackPostHog('api_request_failed', {
      path: p.path,
      method: p.method,
      status: p.status,
      error_code: p.code ?? null,
      // 5xx and network failures are ours; 4xx is usually the shopper hitting a rule.
      server_fault: p.status === 0 || p.status >= 500,
      duration_ms: p.durationMs ?? null,
    });
  },

  /** A render error caught by a Next.js error boundary — the shopper saw "Something went wrong". */
  pageCrashed(p: { boundary: 'route' | 'global'; message: string; digest?: string }): void {
    trackPostHog('page_crashed', {
      boundary: p.boundary,
      // A message can quote the page or its data; on a health catalogue the digest alone finds it in Sentry.
      message: sensitiveCatalog ? null : p.message.slice(0, 300),
      digest: p.digest ?? null,
      path: typeof window === 'undefined' ? null : window.location.pathname,
    });
  },
};

/* ──────────────────────────────────── person identity ──────────────────────────────────── */

/**
 * The only person properties that may reach PostHog. Name, email and phone are left out on
 * purpose: PostHog is an analytics tool, not the customer database, and a person profile that
 * holds contact details turns every analytics export and every PostHog seat into a copy of
 * the CRM. Coarse attributes only.
 */
export interface IdentifyTraits {
  customerType?: 'new' | 'returning';
  signupMethod?: 'email_otp' | 'google' | 'phone_otp';
  /** City, never a full address or PIN code. */
  city?: string;
}

/** An email or a phone number is not an opaque id; refuse it as one. */
const looksLikeContact = (id: string) => id.includes('@') || /^\+?\d[\d\s-]{8,16}$/.test(id);

/**
 * Bind the anonymous browsing session to the customer. PostHog stitches everything the
 * anonymous id did beforehand onto the person, so a purchase keeps the sessions that led
 * to it — which is the whole reason to identify at all.
 *
 * `distinctId` must be the opaque customers.id — never an email or phone. Gated on analytics
 * consent like every capture: identifying is itself a tracking act.
 */
export function identifyUser(distinctId: string, traits: IdentifyTraits = {}): void {
  if (!consent.analytics || !distinctId || looksLikeContact(distinctId)) return;
  // Copied key by key, not spread: a caller casting an object with `email` on it past the type
  // still cannot get it through.
  const set: Params = {};
  if (traits.customerType) set.customer_type = traits.customerType;
  if (traits.signupMethod) set.signup_method = traits.signupMethod;
  if (traits.city) set.city = traits.city.slice(0, 80);
  global<PostHogLike>('posthog')?.identify?.(distinctId, set);
}

/** Sign-out. Without this the next person on a shared device inherits the last one's id. */
export function resetUser(): void {
  global<PostHogLike>('posthog')?.reset?.();
}
