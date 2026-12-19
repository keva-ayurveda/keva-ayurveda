import { stockMessage } from '@store/storefront-kit';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useCart } from '../../lib/cart-context';
import type { ShopProduct } from './shop-data';

/**
 * The card's "+" button: one in-stock variant (and no prescription needed) adds straight away;
 * anything that needs a choice opens the product page.
 */
export function useQuickAdd(rxGate: boolean) {
  const { add } = useCart();
  const [adding, setAdding] = useState<string | null>(null);

  async function quickAdd(p: ShopProduct) {
    const buyable = p.variants.filter((v) => v.inStock);
    if (buyable.length !== 1 || (p.rxRequired && rxGate)) {
      router.push({ pathname: '/product/[handle]', params: { handle: p.handle } });
      return;
    }
    setAdding(p.handle);
    try {
      await add(buyable[0]!.id, 1);
    } catch (err) {
      Alert.alert('Couldn’t add to cart', stockMessage(err, p.title) ?? 'Please try again in a moment.');
    } finally {
      setAdding(null);
    }
  }
  return { quickAdd, adding };
}
