"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { initAnalytics, setConsent } from "@store/analytics";
import { track } from "@/lib/journey";
import { PostHogAnalytics } from "@store/storefront-kit/posthog";
import { site } from "@/content/site";
import { STORE_ENABLED } from "@/lib/store";
import { loadSupabase } from "@/lib/auth";

/*
 * Analytics for the whole site: PostHog (the loader from the kit) and the cookie banner.
 *
 * Before a visitor answers, or after they decline, PostHog counts them without cookies (a daily
 * server-side hash; nothing stored on the device). Accepting turns on cookies, so a journey spans
 * visits and is tied to their account when they sign in. Health-related product names and
 * search terms never reach PostHog (sensitiveCatalog). No ad tags run on this site, so the banner
 * only asks about analytics.
 */

// Before any component's effect can raise an event.
if (typeof window !== "undefined") {
  initAnalytics({
    sensitiveCatalog: true,
    posthogCookieless: true,
    // No ad pixel runs today. If one is added, it stays off every page whose address says something about health.
    pixelExcludePaths: [/^\/(specialities|diseases|treatment|book-consultation|consultation|swarnabindu|account|track|products|collections|shop|search)/],
  });
}

const STORAGE_KEY = "keva_consent";
/** Bump to ask everyone again (e.g. when ad tags are added and the banner asks about ads too). */
const CONSENT_VERSION = 1;
/** Footer "Cookie settings" dispatches this to reopen the banner. */
export const OPEN_CONSENT_EVENT = "keva:consent-open";

type Stored = { v: number; analytics: boolean; at: string };

function readChoice(): Stored | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Stored) : null;
    return parsed && parsed.v === CONSENT_VERSION && typeof parsed.analytics === "boolean" ? parsed : null;
  } catch {
    return null;
  }
}

function saveChoice(analytics: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: CONSENT_VERSION, analytics, at: new Date().toISOString() }));
  } catch {
    /* storage blocked: the choice still applies to this page */
  }
}

function ConsentBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const stored = readChoice();
    if (stored) setConsent({ analytics: stored.analytics, ads: false });
    // Slightly after first paint, so the banner never competes with the page's main content.
    const timer = stored ? undefined : window.setTimeout(() => setOpen(true), 800);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
    };
  }, []);

  const choose = (analytics: boolean) => {
    saveChoice(analytics);
    setConsent({ analytics, ads: false });
    // After the choice is applied: a decline is counted without cookies, an accept with them.
    track("cookie_choice_made", { analytics });
    setOpen(false);
  };

  if (!open || !process.env.NEXT_PUBLIC_POSTHOG_KEY) return null;

  return (
    <section
      aria-label="Cookie choices"
      className="fixed inset-x-3 bottom-3 z-[45] max-lg:bottom-[calc(4.25rem+env(safe-area-inset-bottom))] rounded-3xl border border-forest-900/10 bg-ivory/95 p-5 text-forest-950 shadow-lift backdrop-blur-xl sm:inset-x-auto sm:left-6 sm:bottom-6 sm:max-w-sm lg:left-24"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
          <Cookie aria-hidden className="size-4.5" />
        </span>
        <p className="text-sm leading-relaxed text-forest-900">
          We use cookies to understand how visitors use our website, so we can improve it. They are never used for ads.{" "}
          <Link href="/terms-privacy-policy" className="font-medium text-gold-700 underline underline-offset-2">
            Privacy policy
          </Link>
        </p>
      </div>
      <div className="mt-4 flex gap-2.5">
        <button
          type="button"
          onClick={() => choose(false)}
          className="h-11 flex-1 cursor-pointer rounded-full border border-forest-900/20 px-4 text-sm font-semibold text-forest-950 transition-colors hover:bg-sage/40"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => choose(true)}
          className="h-11 flex-1 cursor-pointer rounded-full bg-forest-900 px-4 text-sm font-semibold text-ivory transition-colors hover:bg-forest-950"
        >
          Accept
        </button>
      </div>
    </section>
  );
}

/** Reopens the cookie banner (footer link). */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}

export function SiteAnalytics() {
  return (
    <>
      <PostHogAnalytics
        posthogKey={process.env.NEXT_PUBLIC_POSTHOG_KEY}
        host={process.env.NEXT_PUBLIC_POSTHOG_HOST}
        siteUrl={site.url}
        force={process.env.NEXT_PUBLIC_POSTHOG_FORCE === "1"}
        cookieless
        getSupabase={STORE_ENABLED ? loadSupabase : undefined}
      />
      <ConsentBanner />
    </>
  );
}
