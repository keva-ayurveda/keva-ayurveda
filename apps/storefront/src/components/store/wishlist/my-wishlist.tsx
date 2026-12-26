"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, Heart, X } from "lucide-react";
import type { WishlistEntry } from "@store/storefront-kit";
import { useWishlist } from "@store/storefront-kit/react";
import { ProductThumb } from "@/components/store/cart/product-thumb";
import { Price } from "@/components/store/catalog/price";
import { storeApi } from "@/lib/store";

type State = { kind: "loading" } | { kind: "error" } | { kind: "ready"; items: WishlistEntry[] };

/**
 * "Your wishlist" on the account page. It reads the list itself rather than from useWishlist(), whose list is
 * also empty when loading fails: here a failure must say so, not claim nothing is saved. After a removal the
 * shared state is refreshed, so hearts elsewhere agree.
 */
export function MyWishlist({ accessToken }: { accessToken: string | null }) {
  const { refresh } = useWishlist();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!accessToken) return;
    let alive = true;
    storeApi.wishlist
      .list(accessToken)
      .then((items) => alive && setState({ kind: "ready", items }))
      .catch(() => alive && setState({ kind: "error" }));
    return () => {
      alive = false;
    };
  }, [accessToken]);

  // "View wishlist" links to /account#wishlist, but this section only exists once the session is read.
  useEffect(() => {
    if (state.kind !== "loading" && window.location.hash === "#wishlist") section.current?.scrollIntoView();
  }, [state.kind]);

  async function remove(item: WishlistEntry) {
    if (!accessToken || removing) return;
    setRemoving(item.productId);
    setNotice(null);
    try {
      await storeApi.wishlist.remove(accessToken, item.productId);
      setState((s) => (s.kind === "ready" ? { kind: "ready", items: s.items.filter((i) => i.productId !== item.productId) } : s));
      setNotice({ error: false, text: `${item.title} removed from your wishlist.` });
      heading.current?.focus({ preventScroll: true }); // the button that had focus is gone
      void refresh();
    } catch {
      setNotice({ error: true, text: `We couldn’t remove ${item.title}. Please try again.` });
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section
      ref={section}
      id="wishlist"
      aria-labelledby="wishlist-title"
      className="scroll-mt-28 rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7"
    >
      <h2 ref={heading} tabIndex={-1} id="wishlist-title" className="flex items-center gap-2 font-display text-xl text-forest-950 outline-none">
        <Heart aria-hidden className="size-5 text-gold-700" />
        Your wishlist
        {state.kind === "ready" && state.items.length > 0 && (
          <span className="font-sans text-sm font-normal tabular-nums text-ink-soft">({state.items.length})</span>
        )}
      </h2>

      {state.kind === "loading" && (
        <div aria-busy="true" className="mt-4 space-y-3">
          <div className="h-20 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
          <div className="h-20 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
        </div>
      )}

      {state.kind === "error" && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          We couldn’t load your wishlist. Refresh the page to try again.
        </p>
      )}

      {state.kind === "ready" &&
        (state.items.length === 0 ? (
          <p className="mt-4 text-sm leading-relaxed text-ink-soft">
            Nothing saved yet. Tap the heart on a product to keep it here.{" "}
            <Link href="/shop" className="font-medium text-gold-700 underline-offset-4 hover:underline">
              Browse the shop
            </Link>
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-forest-900/10">
            {state.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-4 last:pb-0">
                <ProductThumb path={item.imagePath} alt="" className={item.available ? "w-20" : "w-20 opacity-60 grayscale-[35%]"} />
                <div className="min-w-0 flex-1">
                  {item.available ? (
                    <Link
                      href={`/products/${item.handle}`}
                      className="line-clamp-2 text-sm font-medium leading-snug text-forest-950 underline-offset-4 hover:underline"
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-forest-950">{item.title}</p>
                  )}
                  <div className="mt-1.5">
                    {item.available && item.priceAmount > 0 ? (
                      <Price amount={item.priceAmount} compareAt={item.compareAtAmount} size="sm" showSaving={false} />
                    ) : (
                      <p className="text-sm text-ink-soft">No longer available</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  disabled={removing !== null}
                  aria-label={`Remove ${item.title} from wishlist`}
                  title="Remove from wishlist"
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-forest-900 transition-colors hover:bg-sage-100 focus-visible:outline-2 focus-visible:outline-gold-500 disabled:cursor-wait disabled:opacity-50"
                >
                  <X aria-hidden className="size-4.5" />
                </button>
              </li>
            ))}
          </ul>
        ))}

      <p role="status" aria-live="polite" className={notice?.error ? "mt-3 text-sm text-destructive" : "sr-only"}>
        {notice?.text}
      </p>
    </section>
  );
}
