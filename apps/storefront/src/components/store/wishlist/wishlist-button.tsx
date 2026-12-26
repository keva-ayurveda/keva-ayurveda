"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { useWishlist } from "@store/storefront-kit/react";
import { useSignInDialog, SIGN_IN_DIALOG_QUERY } from "@/components/store/account/sign-in-dialog";
import { LOGIN_PATH } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { rememberPending } from "./pending";

/**
 * The heart that saves a product to the customer's wishlist (shown in their account). Signed out, it asks them
 * to sign in (the dialog on desktop, the sign-in page on phones) and the product is saved once they have.
 *
 * - `icon`: the round button on a product card. It sits above the card's stretched link (z-20).
 * - `full`: the labelled button on the product page, with a link to the wishlist once saved.
 */
export function WishlistButton({
  productId,
  title,
  variant = "icon",
  className,
}: {
  productId: string;
  title: string;
  variant?: "icon" | "full";
  className?: string;
}) {
  const { ready, signedIn, isSaved, toggle } = useWishlist();
  const openSignIn = useSignInDialog();
  const router = useRouter();
  const saved = isSaved(productId);

  const onClick = () => {
    if (!ready) return;
    if (signedIn) {
      void toggle(productId, variant === "icon" ? "product_card" : "pdp");
      return;
    }
    rememberPending(productId);
    if (openSignIn && window.matchMedia(SIGN_IN_DIALOG_QUERY).matches) openSignIn();
    else router.push(`${LOGIN_PATH}?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  };

  const heart = (size: string) => (
    <Heart
      aria-hidden
      className={cn(size, "transition-[fill,scale] duration-200 ease-out", saved ? "scale-110 fill-current" : "fill-transparent")}
      strokeWidth={1.8}
    />
  );

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        aria-label={`Save ${title} to wishlist`}
        title={saved ? "Remove from wishlist" : "Save to wishlist"}
        className={cn(
          "z-20 grid size-10 cursor-pointer place-items-center rounded-full bg-white/95 ring-1 ring-forest-900/10 transition-[color,scale] duration-200 ease-out",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 active:scale-90",
          saved ? "text-red-700" : "text-forest-900 hover:text-red-700",
          className,
        )}
      >
        {heart("size-4.5")}
      </button>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", className)}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        aria-label={`Save ${title} to wishlist`}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-forest-900/20 bg-white/80 px-5 text-sm font-semibold text-forest-900 transition-colors hover:border-forest-900/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
      >
        <span className={saved ? "text-red-700" : undefined}>{heart("size-4.5")}</span>
        {saved ? "Saved to wishlist" : "Save to wishlist"}
      </button>
      {saved && (
        <Link href="/account#wishlist" className="text-sm font-medium text-gold-700 underline-offset-4 hover:underline">
          View wishlist
        </Link>
      )}
    </div>
  );
}
