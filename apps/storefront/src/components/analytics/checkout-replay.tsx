"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/*
 * Session Replay for the checkout flow only: cart, checkout and the order confirmation. Added here
 * rather than started in instrumentation-client.ts, so the replay code (about 30 KB gzipped) loads with
 * these routes and not with the rest of the site. Once started, a replay follows the shopper until they
 * leave or go idle, so a problem on the way out of checkout is recorded too. The SDK's defaults mask all
 * text and inputs and block media: names, addresses and card details are never in a recording.
 */
export function CheckoutReplay() {
  useEffect(() => {
    if (!Sentry.getClient() || Sentry.getReplay()) return;
    Sentry.addIntegration(Sentry.replayIntegration());
  }, []);
  return null;
}
