import type { StoreFeatures } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";

/*
 * The store's feature switches (GET /v1/features), read once per page load in the browser and
 * shared by whoever asks. Only for deciding what to show: the API enforces every flag itself.
 * No API configured, or the request fails: every feature counts as off.
 */

let pending: Promise<StoreFeatures> | null = null;

export function loadFeatures(): Promise<StoreFeatures> {
  if (!process.env.NEXT_PUBLIC_API_URL?.trim()) return Promise.resolve({});
  pending ??= storeApi.features.get().catch(() => {
    pending = null;
    return {};
  });
  return pending;
}
