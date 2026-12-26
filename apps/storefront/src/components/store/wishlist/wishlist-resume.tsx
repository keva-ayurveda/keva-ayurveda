"use client";

import { useEffect } from "react";
import { useWishlist } from "@store/storefront-kit/react";
import { takePending } from "./pending";

/** Saves the product a shopper tapped the heart on before signing in. Renders nothing. */
export function WishlistResume() {
  const { signedIn, isSaved, toggle } = useWishlist();
  useEffect(() => {
    if (!signedIn) return;
    const productId = takePending();
    if (productId && !isSaved(productId)) void toggle(productId, "after_sign_in");
  }, [signedIn, isSaved, toggle]);
  return null;
}
