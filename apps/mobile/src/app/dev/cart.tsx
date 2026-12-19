import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useProduct } from '../../features/shop/queries';
import { useCart } from '../../lib/cart-context';
import { Header, Loading, Notice, Screen } from '../../ui';

/**
 * Dev builds only (registered behind __DEV__ in the root layout). Adds one unit of a product's first variant to the cart, then opens
 * the cart, so cart and checkout can be checked in the simulator without tapping: keva://dev/cart?handle=demo-product-1
 */
export default function DevCartScreen() {
  const { handle = 'demo-product-1' } = useLocalSearchParams<{ handle?: string }>();
  const { data: product, isError } = useProduct(handle);
  const { add, ready } = useCart();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const variant = product?.variants[0];
    if (!variant || !ready || started.current) return;
    started.current = true;
    add(variant.id, 1).then(
      () => router.replace('/cart'),
      (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
    );
  }, [product, ready, add]);

  return (
    <Screen header={<Header title="Dev: fill cart" onBack={router.back} />}>
      {isError || error ? <Notice tone="danger" title="Couldn’t add">{error ?? `No product "${handle}"`}</Notice> : <Loading />}
    </Screen>
  );
}
