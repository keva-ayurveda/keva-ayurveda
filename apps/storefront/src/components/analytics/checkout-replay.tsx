"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/*
 * Session Replay for the checkout flow only: cart, checkout and the order confirmation. Added here
 * rather than started in instrumentation-client.ts, so the replay code (about 30 KB gzipped) loads with
 * these routes and not with the rest of the site. It stops when the shopper leaves these pages, so a visit to
 * a speciality or consultation page is never recorded, and starts again if they come back. The SDK's defaults
 * mask all text and inputs and block media: names, addresses and card details are never in a recording.
 */
const inCheckout = () => /^\/(cart|checkout)(\/|$)/.test(window.location.pathname);

export function CheckoutReplay() {
  useEffect(() => {
    if (!Sentry.getClient()) return;
    const replay = Sentry.getReplay();
    // getReplayId() is unset while stopped. Moving from cart to checkout leaves the recording running.
    if (!replay) Sentry.addIntegration(Sentry.replayIntegration());
    else if (!replay.getReplayId()) replay.start();
    return () => {
      if (!inCheckout()) void Sentry.getReplay()?.stop();
    };
  }, []);
  return null;
}
