'use client';

/**
 * PostHog loader: the sink behind every `ecommerce.*` / `engagement.*` call in @store/analytics.
 * Those helpers read `window.posthog` and hold events until `markPostHogReady()`, so without this
 * component the whole instrumentation layer is silently inert.
 *
 *   <PostHogAnalytics posthogKey={...} siteUrl="https://www.example.com" cookieless getSupabase={...} />
 *
 * Mount it once in the root layout. It needs, in the app:
 *   - `initAnalytics({ ..., posthogCookieless: true })` when `cookieless` is set (same flag both sides);
 *   - a same-origin proxy: next.config rewrites `/ingest/static/*` and `/ingest/array/*` to the
 *     assets host and `/ingest/*` to the ingest host, plus `skipTrailingSlashRedirect: true`
 *     (see docs/analytics.md);
 *   - a cookie banner that calls `setConsent()` on every page load and on the visitor's choice.
 *
 * Ported from CARIBOUELK's storefront, where it runs in production.
 */

import { Suspense, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  applyPostHogConsent,
  POSTHOG_COOKIELESS_DEFAULTS,
  POSTHOG_PRIVACY_DEFAULTS,
  engagement,
  identifyUser,
  markPostHogReady,
  markPostHogUnavailable,
  resetUser,
} from '@store/analytics';
import type { GetSupabase } from '../react/auth';
import { scrubUrl } from './scrub-url';

type PostHog = (typeof import('posthog-js'))['default'];

const DEFAULT_HOST = 'https://us.i.posthog.com';

/**
 * Trim, add a missing scheme, drop a trailing slash; fall back to the US host when it won't parse.
 * A malformed host fails the build (Next validates rewrite destinations), so normalise rather
 * than trust a pasted env value. Use the same function in next.config's rewrites.
 */
export function posthogIngestHost(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_HOST;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    new URL(withScheme);
  } catch {
    return DEFAULT_HOST;
  }
  return withScheme;
}

/** The SDK bundle and its extensions are served from a separate assets host. */
export function posthogAssetsHost(ingest: string): string {
  return ingest.replace('://us.i.', '://us-assets.i.').replace('://eu.i.', '://eu-assets.i.');
}

/** The app you log into, for `ui_host`: derived so the two can't drift onto different regions. */
export function posthogUiHost(ingest: string): string {
  return ingest.replace('.i.posthog.com', '.posthog.com');
}

/** posthog-js adds the page URL and referrer to every event itself, so they are cleaned on the way out. */
function scrubProperties(props: Record<string, unknown> | undefined): void {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'string' && /(url|referrer|pathname)$/i.test(key)) props[key] = scrubUrl(value);
    // Web vitals carry one entry per metric, each with its own $current_url.
    else if (value && typeof value === 'object' && key.startsWith('$web_vitals')) scrubProperties(value as Record<string, unknown>);
  }
}

export interface PostHogAnalyticsProps {
  /** Project API key (phc_…). Public. Unset = PostHog stays off and queued events are dropped. */
  posthogKey?: string;
  /** Ingest host of the project's region, e.g. https://us.i.posthog.com. */
  host?: string;
  /**
   * The live site's URL. PostHog only loads on this hostname (www. ignored), so localhost,
   * preview and staging traffic never reaches the live project.
   */
  siteUrl: string;
  /** Load on any host. Sends REAL events from localhost: switch it off again after checking. */
  force?: boolean;
  /** Count visitors without cookies until they accept (pair with initAnalytics({ posthogCookieless: true })). */
  cookieless?: boolean;
  /** When the store has sign-in: ties the visit to the customer (after consent) and resets on sign-out. */
  getSupabase?: GetSupabase;
  /** Record taps on WhatsApp / phone / email links as `contact_clicked`. Default true. */
  trackContactClicks?: boolean;
}

/* ---- deferred singleton ----------------------------------------------------------------
   Calls queue until the SDK has landed. React runs child effects before parent effects, so the
   first pageview always beats init(); dropping it would lose the landing page that starts every
   funnel. */

let instance: PostHog | null = null;
let queue: ((ph: PostHog) => void)[] = [];
let state: 'idle' | 'loading' | 'ready' | 'disabled' = 'idle';

function withPostHog(fn: (ph: PostHog) => void) {
  if (state === 'disabled') return;
  if (instance) fn(instance);
  else queue.push(fn);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isLiveHost(siteUrl: string, force?: boolean): boolean {
  if (force) return true;
  if (typeof window === 'undefined') return false;
  return window.location.hostname.replace(/^www\./, '') === hostOf(siteUrl);
}

async function loadPostHog(p: PostHogAnalyticsProps) {
  if (state !== 'idle') return;
  if (!p.posthogKey || !isLiveHost(p.siteUrl, p.force)) {
    state = 'disabled';
    queue = [];
    markPostHogUnavailable();
    return;
  }
  state = 'loading';

  // Dynamic: posthog-js is ~80 kB brotli and nothing a visitor sees depends on it.
  const { default: posthog } = await import('posthog-js');
  const ingest = posthogIngestHost(p.host);
  if (!posthog.__loaded) {
    posthog.init(p.posthogKey, {
      // Autocapture and session replay off, person profiles only for identified users, opted
      // out until consent (with cookieless: counted without cookies until consent).
      ...(p.cookieless ? POSTHOG_COOKIELESS_DEFAULTS : POSTHOG_PRIVACY_DEFAULTS),
      // Same-origin ingestion through the app's /ingest rewrite: requests to a posthog.com host
      // are on every tracker blocklist, same-origin ones are not.
      api_host: '/ingest',
      ui_host: posthogUiHost(ingest),
      // App Router navigations don't reload the page; PageViews below sends one per route.
      capture_pageview: false,
      capture_pageleave: true,
      // Core Web Vitals from real phones on real networks, as `$web_vitals`.
      capture_performance: { web_vitals: true },
      // Uncaught errors as `$exception`, so a broken page shows up in Error tracking.
      capture_exceptions: true,
      before_send: (event) => {
        if (event) {
          scrubProperties(event.properties);
          scrubProperties(event.$set);
          scrubProperties(event.$set_once);
        }
        return event;
      },
    });
  }
  // @store/analytics talks to this global instead of importing posthog-js.
  (window as unknown as Record<string, unknown>).posthog = posthog;

  instance = posthog;
  state = 'ready';
  // The visitor's choice first (opt in, or opt out = cookieless), so nothing goes out under the
  // SDK's opted-out default. Then the queued pageviews, then the events raised on those pages:
  // a product page's product_viewed must never land ahead of its $pageview, or funnels starting
  // at a pageview count that visitor as dropped.
  applyPostHogConsent();
  const pending = queue;
  queue = [];
  pending.forEach((fn) => fn(posthog));
  markPostHogReady();
}

/** Start the download once the browser is idle, with a timeout so a busy page can't starve it. */
function loadWhenIdle(p: PostHogAnalyticsProps): () => void {
  const idle = window.requestIdleCallback;
  if (typeof idle === 'function') {
    const handle = idle(() => void loadPostHog(p), { timeout: 4000 });
    return () => window.cancelIdleCallback?.(handle);
  }
  const handle = window.setTimeout(() => void loadPostHog(p), 1500);
  return () => window.clearTimeout(handle);
}

/** One `$pageview` per App Router route, including the first. */
function PageViews() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    // Read the URL now: the visitor may have moved on by the time the SDK lands.
    const qs = searchParams.toString();
    const path = scrubUrl(qs ? `${pathname}?${qs}` : pathname);
    const href = scrubUrl(window.location.href);
    withPostHog((ph) => ph.capture('$pageview', { $current_url: href, pathname: path }));
  }, [pathname, searchParams]);

  return null;
}

/** WhatsApp / phone / email from a link's href; null for anything else. */
export function contactChannel(href: string): 'whatsapp' | 'phone' | 'email' | null {
  const h = href.trim().toLowerCase();
  if (h.startsWith('tel:')) return 'phone';
  if (h.startsWith('mailto:')) return 'email';
  if (h.startsWith('whatsapp:')) return 'whatsapp';
  try {
    const host = new URL(h).hostname.replace(/^www\./, '');
    if (host === 'wa.me' || host === 'api.whatsapp.com' || host === 'web.whatsapp.com' || host === 'whatsapp.com') return 'whatsapp';
  } catch {
    /* relative or malformed: not a contact link */
  }
  return null;
}

/**
 * Where on the page a link sat: the nearest `data-analytics-placement`, else header / footer /
 * the enclosing section's id, else "page".
 */
function placementOf(el: Element): string {
  const marked = el.closest('[data-analytics-placement]')?.getAttribute('data-analytics-placement');
  if (marked) return marked.slice(0, 40);
  if (el.closest('header')) return 'header';
  if (el.closest('footer')) return 'footer';
  const section = el.closest('section[id]')?.id;
  return section ? section.slice(0, 40) : 'page';
}

/**
 * Taps on contact links, from one listener instead of every link. Read after the click has been
 * handled: a link another handler took over (preventDefault, e.g. a booking CTA that opens a
 * form instead of WhatsApp) is not a contact.
 */
function ContactClicks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!a) return;
      const channel = contactChannel(a.getAttribute('href') ?? '');
      if (!channel) return;
      const placement = placementOf(a);
      setTimeout(() => {
        if (!e.defaultPrevented) engagement.contactClicked({ channel, placement });
      }, 0);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}

/**
 * Ties the visit to the customer once they sign in (only after analytics consent: identifyUser
 * checks), and cuts it loose on sign-out so the next person on a shared phone starts fresh.
 * Sign-in events themselves are reported where sign-in happens, not here.
 */
function Identity({ getSupabase }: { getSupabase: GetSupabase }) {
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      let supabase: Awaited<ReturnType<GetSupabase>>;
      try {
        supabase = await getSupabase();
      } catch {
        return;
      }
      if (cancelled) return;

      const apply = (user: { id: string; app_metadata?: { provider?: string } } | null | undefined) => {
        if (!user) return;
        withPostHog((ph) => {
          if (ph.get_distinct_id() === user.id) return;
          const provider = user.app_metadata?.provider;
          identifyUser(user.id, {
            signupMethod: provider === 'google' ? 'google' : provider === 'phone' ? 'phone_otp' : 'email_otp',
          });
        });
      };

      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      apply(data.session?.user);

      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') withPostHog(() => resetUser());
        else apply(session?.user);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
      if (cancelled) unsubscribe();
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [getSupabase]);

  return null;
}

export function PostHogAnalytics(props: PostHogAnalyticsProps) {
  const { posthogKey, siteUrl, force, getSupabase, trackContactClicks = true } = props;

  useEffect(() => loadWhenIdle(props), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!posthogKey) return null;
  const live = typeof window === 'undefined' || isLiveHost(siteUrl, force);

  return (
    <>
      {/* useSearchParams needs a Suspense boundary, or it opts every page out of static rendering. */}
      <Suspense fallback={null}>
        <PageViews />
      </Suspense>
      {trackContactClicks && <ContactClicks />}
      {getSupabase && live && <Identity getSupabase={getSupabase} />}
    </>
  );
}
