import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { ConfirmationSkeleton, ConfirmationView } from "@/components/store/checkout/confirmation-view";
import { CheckoutReplay } from "@/components/analytics/checkout-replay";

export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
};

/**
 * Order confirmation. The order number is a runtime param and every detail on the page belongs
 * to one shopper, so the server prerenders only the skeleton; `ConfirmationView` is browser-only
 * and reads the order through the API with the contact used at checkout.
 */
export default function ConfirmationPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <>
      <Suspense fallback={<ConfirmationSkeleton />}>
        <ConfirmationView />
      </Suspense>
      <CheckoutReplay />
    </>
  );
}
