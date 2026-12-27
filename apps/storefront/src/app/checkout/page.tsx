import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { CheckoutForm, CheckoutSkeleton } from "@/components/store/checkout/checkout-form";
import { CheckoutReplay } from "@/components/analytics/checkout-replay";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

/**
 * Checkout (sign-in required). The server prerenders only the skeleton: `CheckoutForm` is browser-only
 * (`use(browser())`), since everything on it is the shopper's own cart and details, read from
 * browser storage. No user data is ever rendered or cached on the server.
 */
export default function CheckoutPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <>
      {/* Marker: hides the floating call/chat buttons on mobile, where this page has its own bottom bar (globals.css). */}
      <span hidden data-hide-floating-actions />
      <Suspense fallback={<CheckoutSkeleton />}>
        <CheckoutForm />
      </Suspense>
      <CheckoutReplay />
    </>
  );
}
