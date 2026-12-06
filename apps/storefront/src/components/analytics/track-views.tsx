"use client";

import { useEffect } from "react";
import { ecommerce, type TrackedItem } from "@store/analytics";

/*
 * Catalogue views for the shop funnel (product_list_viewed → product_viewed → add to cart → …).
 * Health-related titles, handles and ids are stripped by @store/analytics before PostHog
 * (initAnalytics({ sensitiveCatalog: true })): only prices, positions and counts go out.
 */

/** Once per product page view. */
export function TrackProductView({ item }: { item: TrackedItem }) {
  const key = item.handle;
  useEffect(() => {
    ecommerce.productViewed(item);
    // The product, not the object identity, decides when this is a new view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/** Once per list shown (shop, a collection, related products). */
export function TrackListView({ listName, items }: { listName: string; items: TrackedItem[] }) {
  const key = `${listName}|${items.map((i) => i.handle).join(",")}`;
  useEffect(() => {
    if (items.length) ecommerce.productListViewed({ listName, items });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
