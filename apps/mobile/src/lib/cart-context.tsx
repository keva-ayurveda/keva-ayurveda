import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Cart, PaymentMethod } from '@store/storefront-kit';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import { CART_STORAGE_KEY, cartRefFrom, parseCartRef, shouldClearCart, type CartRef } from './cart-store';

interface CartState {
  cart: Cart | null;
  ref: CartRef | null;
  count: number;
  /** True while the first load or an add is in flight. */
  busy: boolean;
  ready: boolean;
  add: (variantId: string, quantity?: number) => Promise<Cart>;
  update: (lineId: string, quantity: number) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
  applyCode: (code: string | null, method?: PaymentMethod) => Promise<Cart | null>;
  /** Re-read the cart (totals depend on payment method and code). */
  refresh: (method?: PaymentMethod) => Promise<void>;
  clear: () => Promise<void>;
}

const CartContext = createContext<CartState | null>(null);

/**
 * Native counterpart of storefront-kit's web CartProvider: same API calls, AsyncStorage instead of
 * localStorage, and no drawer or analytics (the app has a cart screen).
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [ref, setRef] = useState<CartRef | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const refRef = useRef<CartRef | null>(null);
  /** Newest quantity change wins over a slower earlier response. */
  const ticket = useRef(0);

  const store = useCallback(async (next: CartRef | null) => {
    refRef.current = next;
    setRef(next);
    if (next) await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(CART_STORAGE_KEY);
  }, []);

  const clear = useCallback(async () => {
    setCart(null);
    await store(null);
  }, [store]);

  const handle = useCallback(
    async (err: unknown) => {
      if (shouldClearCart(err)) await clear();
      throw err;
    },
    [clear],
  );

  const refresh = useCallback(
    async (method: PaymentMethod = 'prepaid') => {
      const r = refRef.current;
      if (!r) return;
      try {
        setCart(await api.cart.get(r.id, r.token, method));
      } catch (err) {
        if (shouldClearCart(err)) await clear();
      }
    },
    [clear],
  );

  useEffect(() => {
    void (async () => {
      const r = parseCartRef(await AsyncStorage.getItem(CART_STORAGE_KEY));
      refRef.current = r;
      setRef(r);
      if (r) {
        setBusy(true);
        await refresh();
        setBusy(false);
      }
      setReady(true);
    })();
  }, [refresh]);

  const add = useCallback(
    async (variantId: string, quantity = 1) => {
      setBusy(true);
      try {
        const r = refRef.current;
        let next: Cart;
        try {
          next = r ? await api.cart.addItem(r.id, r.token, variantId, quantity) : await api.cart.create(variantId, quantity);
        } catch (err) {
          // A dead cart: start a new one with this item instead of failing the tap.
          if (r && shouldClearCart(err)) {
            await clear();
            next = await api.cart.create(variantId, quantity);
          } else throw err;
        }
        await store(cartRefFrom(next, refRef.current));
        setCart(next);
        return next;
      } finally {
        setBusy(false);
      }
    },
    [clear, store],
  );

  const mutate = useCallback(
    async (lineId: string, quantity: number, send: (r: CartRef) => Promise<Cart>) => {
      const r = refRef.current;
      if (!r) return;
      const mine = ++ticket.current;
      setCart((c) =>
        c ? { ...c, lines: c.lines.map((l) => (l.id === lineId ? { ...l, quantity, lineTotal: l.unitPriceAmount * quantity } : l)).filter((l) => l.quantity > 0) } : c,
      );
      try {
        const next = await send(r);
        if (mine === ticket.current) setCart(next);
      } catch (err) {
        if (mine === ticket.current) await refresh();
        await handle(err);
      }
    },
    [handle, refresh],
  );

  const update = useCallback(
    (lineId: string, quantity: number) => mutate(lineId, quantity, (r) => api.cart.updateItem(r.id, r.token, lineId, quantity)),
    [mutate],
  );
  const remove = useCallback((lineId: string) => mutate(lineId, 0, (r) => api.cart.removeItem(r.id, r.token, lineId)), [mutate]);

  const applyCode = useCallback(
    async (code: string | null, method: PaymentMethod = 'prepaid') => {
      const r = refRef.current;
      if (!r) return null;
      try {
        const next = await api.cart.applyDiscount(r.id, r.token, code, method);
        setCart(next);
        return next;
      } catch (err) {
        return handle(err);
      }
    },
    [handle],
  );

  const value = useMemo<CartState>(
    () => ({ cart, ref, count: cart?.itemCount ?? 0, busy, ready, add, update, remove, applyCode, refresh, clear }),
    [cart, ref, busy, ready, add, update, remove, applyCode, refresh, clear],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const c = useContext(CartContext);
  if (!c) throw new Error('useCart must be used inside CartProvider');
  return c;
}
