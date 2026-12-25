import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { CartView } from "@/components/store/cart/cart-view";
import { CheckoutReplay } from "@/components/analytics/checkout-replay";

export const metadata: Metadata = {
  title: "Your cart",
  robots: { index: false, follow: true },
};

/**
 * The cart is per shopper and lives in the browser (a token in localStorage), so the server only
 * prerenders the empty shell; `CartView` fills it in on the client. Nothing user-specific is
 * ever rendered or cached on the server.
 */
export default function CartPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <>
      {/* Marker: hides the floating call/chat buttons on mobile, where this page has its own bottom bar (globals.css). */}
      <span hidden data-hide-floating-actions />
      <CartView />
      <CheckoutReplay />
    </>
  );
}
