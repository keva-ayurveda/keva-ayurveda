'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { engagement } from '@store/analytics';
import type { StoreApi, WishlistEntry } from '../api';
import { useAuth } from './auth';

interface WishlistState {
  /** product ids the signed-in customer has saved */
  ids: Set<string>;
  entries: WishlistEntry[];
  count: number;
  loading: boolean;
  /** false until the auth check has resolved, to avoid flashing a wrong heart state */
  ready: boolean;
  signedIn: boolean;
  isSaved: (productId: string) => boolean;
  toggle: (productId: string, source?: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const WishlistContext = createContext<WishlistState | null>(null);

/** Must sit inside AuthProvider. */
export function WishlistProvider({ api, children }: { api: StoreApi; children: ReactNode }) {
  const { accessToken, ready } = useAuth();
  const [entries, setEntries] = useState<WishlistEntry[]>([]);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (token: string) => {
      setLoading(true);
      try {
        const list = await api.wishlist.list(token);
        setEntries(list);
        setIds(new Set(list.map((e) => e.productId)));
      } catch {
        setEntries([]);
        setIds(new Set());
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    if (accessToken) void load(accessToken);
    else {
      // Signed out: drop the local copy so the next user never sees it.
      setEntries([]);
      setIds(new Set());
    }
  }, [accessToken, load]);

  const refresh = useCallback(async () => {
    if (accessToken) await load(accessToken);
  }, [accessToken, load]);

  const toggle = useCallback(
    async (productId: string, source = 'heart_button') => {
      if (!accessToken) return;
      const saving = !ids.has(productId);
      // Optimistic: the heart must respond on the tap, not after the round trip.
      setIds((prev) => {
        const next = new Set(prev);
        if (saving) next.add(productId);
        else next.delete(productId);
        return next;
      });
      if (!saving) setEntries((prev) => prev.filter((e) => e.productId !== productId));
      try {
        if (saving) {
          await api.wishlist.add(accessToken, productId);
          await load(accessToken); // pull the enriched row back for the wishlist page
        } else {
          await api.wishlist.remove(accessToken, productId);
        }
        // Reported here only, after the server accepted it, so one tap is never counted twice.
        engagement.wishlistToggled({ productId, saved: saving, source });
      } catch {
        await load(accessToken); // roll back to whatever the server actually has
      }
    },
    [accessToken, ids, load, api],
  );

  const value = useMemo<WishlistState>(
    () => ({
      ids, entries, count: ids.size, loading, ready, signedIn: !!accessToken,
      isSaved: (id: string) => ids.has(id), toggle, refresh,
    }),
    [ids, entries, loading, ready, accessToken, toggle, refresh],
  );
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistState {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider');
  return ctx;
}
