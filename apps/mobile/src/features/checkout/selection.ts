import { useSyncExternalStore } from 'react';

/**
 * The address chosen for this checkout. The add-address modal sets it when it saves, so checkout
 * picks up the new address on return without passing it through navigation params.
 */
let selectedAddressId: string | null = null;
const listeners = new Set<() => void>();

export function selectAddress(id: string | null) {
  selectedAddressId = id;
  listeners.forEach((l) => l());
}

export function useSelectedAddressId(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selectedAddressId,
  );
}
