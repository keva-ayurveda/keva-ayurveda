"use client";

import type { ComponentProps } from "react";
import { AuthProvider, CartProvider, WishlistProvider } from "@store/storefront-kit/react";
import { CART_STORAGE_KEY, STORE_ENABLED, storeApi } from "@/lib/store";
import { loadSupabase } from "@/lib/auth";
import { SignInDialogProvider } from "@/components/store/account/sign-in-dialog";
import { WishlistResume } from "@/components/store/wishlist/wishlist-resume";

// storefront-kit is an injected workspace dependency with its own @types/react copy, so take the
// children type from the kit's component rather than from this app's ReactNode.
type Props = { children: ComponentProps<typeof CartProvider>["children"] };

/** Sign-in, wishlist and cart state, plus the desktop sign-in dialog, for the whole site. A no-op wrapper while the shop is switched off. */
export function StoreProviders({ children }: Props) {
  if (!STORE_ENABLED) return <>{children}</>;
  return (
    <AuthProvider getSupabase={loadSupabase}>
      <WishlistProvider api={storeApi}>
        <WishlistResume />
        <CartProvider api={storeApi} storageKey={CART_STORAGE_KEY}>
          <SignInDialogProvider>{children}</SignInDialogProvider>
        </CartProvider>
      </WishlistProvider>
    </AuthProvider>
  );
}
