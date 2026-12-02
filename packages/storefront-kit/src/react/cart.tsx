'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ecommerce, type TrackedItem } from '@store/analytics';
import type { ApiError, StoreApi } from '../api';
import type { Cart, CartLine } from '../types';

/** Where an add came from, so a one-tap add on a card is separable from a considered PDP add. */
export type AddSource = 'pdp' | 'quick_add' | 'cart';

/** CartLine has no product id (lines are keyed by variant), so the handle is the stable identifier. */
export function trackedItem(line: CartLine, quantity = line.quantity): TrackedItem {
  return {
    handle: line.productHandle,
    title: line.productTitle,
    priceAmount: line.unitPriceAmount,
    quantity,
    variant: line.variantTitle,
  };
}

interface Stored {
  id: string;
  token: string;
}

export interface CartState {
  cart: Cart | null;
  count: number;
  loading: boolean;
  open: boolean;
  openCart: () => void;
  closeCart: () => void;
  /** `openDrawer` defaults to true; quick-add on a card passes false so the grid isn't covered. */
  addItem: (variantId: string, quantity?: number, opts?: { openDrawer?: boolean; source?: AddSource }) => Promise<void>;
  updateItem: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  refresh: () => Promise<void>;
  clearCart: () => void;
  stored: Stored | null;
}

const CartContext = createContext<CartState | null>(null);

/**
 * Project a quantity change onto the cart we hold so the number moves on click, not after a
 * round-trip. Only arithmetic figures are touched; tax, shipping and discounts are the server's call.
 */
function patchQuantity(cart: Cart, itemId: string, quantity: number): Cart {
  const lines =
    quantity <= 0
      ? cart.lines.filter((l) => l.id !== itemId)
      : cart.lines.map((l) => (l.id === itemId ? { ...l, quantity, lineTotal: l.unitPriceAmount * quantity } : l));
  return { ...cart, lines, itemCount: lines.reduce((n, l) => n + l.quantity, 0) };
}

export interface CartProviderProps {
  api: StoreApi;
  /** localStorage key; make it unique per store, e.g. "acme_cart". */
  storageKey?: string;
  children: ReactNode;
}

export function CartProvider({ api, storageKey = 'store_cart', children }: CartProviderProps) {
  const cartApi = api.cart;
  const [stored, setStored] = useState<Stored | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  /** Ticket for the newest in-flight quantity change. */
  const mutation = useRef(0);

  const readStored = useCallback((): Stored | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as Stored) : null;
    } catch {
      return null;
    }
  }, [storageKey]);

  const writeStored = useCallback(
    (s: Stored | null) => {
      try {
        if (s) localStorage.setItem(storageKey, JSON.stringify(s));
        else localStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  );

  const hydrate = useCallback(
    async (s: Stored) => {
      setLoading(true);
      try {
        setCart(await cartApi.get(s.id, s.token));
      } catch (err) {
        if ((err as ApiError)?.status === 404) {
          writeStored(null);
          setStored(null);
          setCart(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [cartApi, writeStored],
  );

  useEffect(() => {
    const s = readStored();
    setStored(s);
    if (s) void hydrate(s);
  }, [hydrate, readStored]);

  const addItem = useCallback<CartState['addItem']>(
    async (variantId, quantity = 1, opts) => {
      setLoading(true);
      try {
        const s = readStored();
        let next: Cart;
        if (!s) {
          next = await cartApi.create(variantId, quantity);
          const ref = { id: next.id, token: next.token! };
          writeStored(ref);
          setStored(ref);
        } else {
          next = await cartApi.addItem(s.id, s.token, variantId, quantity);
        }
        setCart(next);
        // Reported off the server's response so title/price/variant are what was actually charged.
        const line = next.lines.find((l) => l.variantId === variantId);
        if (line) ecommerce.productAddedToCart(trackedItem(line, quantity), opts?.source ?? 'pdp');
        if (opts?.openDrawer !== false) setOpen(true);
      } catch (err) {
        if ((err as { body?: { error?: string } })?.body?.error === 'out_of_stock') {
          ecommerce.outOfStockBlocked({ variantId, where: 'add_to_cart' });
        }
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [cartApi, readStored, writeStored],
  );

  /** Optimistic quantity mutation. Does not raise `loading`, which would disable the steppers. */
  const mutate = useCallback(
    async (itemId: string, quantity: number, send: (s: Stored) => Promise<Cart>) => {
      const s = readStored();
      if (!s) return;
      // Only the newest request's answer is current; an earlier, slower response must not overwrite it.
      const ticket = ++mutation.current;
      setCart((c) => (c ? patchQuantity(c, itemId, quantity) : c));
      try {
        const server = await send(s);
        if (ticket === mutation.current) setCart(server);
      } catch (err) {
        if (ticket === mutation.current) await hydrate(s);
        throw err;
      }
    },
    [hydrate, readStored],
  );

  const updateItem = useCallback(
    async (itemId: string, quantity: number) => {
      const line = cart?.lines.find((l) => l.id === itemId);
      await mutate(itemId, quantity, (s) => cartApi.updateItem(s.id, s.token, itemId, quantity));
      if (!line) return;
      if (quantity <= 0) ecommerce.productRemovedFromCart(trackedItem(line), 'stepper');
      else
        ecommerce.cartQuantityChanged(trackedItem(line, quantity), {
          from: line.quantity,
          to: quantity,
          source: 'stepper',
        });
    },
    [mutate, cart, cartApi],
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      const line = cart?.lines.find((l) => l.id === itemId);
      await mutate(itemId, 0, (s) => cartApi.removeItem(s.id, s.token, itemId));
      if (line) ecommerce.productRemovedFromCart(trackedItem(line), 'remove_button');
    },
    [mutate, cart, cartApi],
  );

  const refresh = useCallback(async () => {
    const s = readStored();
    if (s) await hydrate(s);
  }, [hydrate, readStored]);

  const clearCart = useCallback(() => {
    writeStored(null);
    setStored(null);
    setCart(null);
    setOpen(false);
  }, [writeStored]);

  const count = cart?.itemCount ?? 0;

  const openCart = useCallback(() => {
    setOpen(true);
    const lines = cart?.lines ?? [];
    if (lines.length) ecommerce.cartViewed({ items: lines.map((l) => trackedItem(l)), surface: 'drawer' });
  }, [cart]);

  const value = useMemo<CartState>(
    () => ({
      cart,
      count,
      loading,
      open,
      openCart,
      closeCart: () => setOpen(false),
      addItem,
      updateItem,
      removeItem,
      refresh,
      clearCart,
      stored,
    }),
    [cart, count, loading, open, openCart, addItem, updateItem, removeItem, refresh, clearCart, stored],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const c = useContext(CartContext);
  if (!c) throw new Error('useCart must be used within CartProvider');
  return c;
}
