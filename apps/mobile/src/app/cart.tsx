import { inr } from '@store/storefront-kit';
import { router } from 'expo-router';
import { useState } from 'react';
import { CartLineRow } from '../features/cart/CartLineRow';
import { CouponField } from '../features/cart/CouponField';
import { TotalsCard } from '../features/cart/TotalsCard';
import { PrescriptionCard } from '../features/prescriptions/PrescriptionCard';
import { usePrescriptionGate } from '../features/shop/queries';
import { useCart } from '../lib/cart-context';
import { Button, Card, Divider, EmptyState, Header, Loading, Notice, Screen, Stack, Text } from '../ui';

export default function CartScreen() {
  const { cart, ready, count, refresh } = useCart();
  const rxGate = usePrescriptionGate();
  const [refreshing, setRefreshing] = useState(false);
  const header = <Header title="Your cart" subtitle={count ? `${count} item${count === 1 ? '' : 's'}` : undefined} onBack={() => router.back()} />;

  if (!ready) {
    return (
      <Screen header={header} scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (!cart || cart.lines.length === 0) {
    return (
      <Screen header={header}>
        <EmptyState icon="bag" title="Your cart is empty" body="Browse remedies, oils and wellness essentials in the store." actionLabel="Go to store" onAction={() => router.replace('/store')} />
      </Screen>
    );
  }

  const needsRx = rxGate && cart.lines.some((l) => l.rxRequired);
  const outOfStock = cart.lines.some((l) => !l.inStock || l.quantity > l.available);

  return (
    <Screen
      header={header}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await refresh();
        setRefreshing(false);
      }}
      footer={
        <Button
          label={`Proceed to checkout · ${inr(cart.totals.totalAmount)}`}
          icon="arrowRight"
          iconPosition="right"
          block
          disabled={outOfStock}
          onPress={() => router.push('/checkout')}
        />
      }
    >
      <Stack gap="lg">
        <Card>
          <Stack gap="lg">
            {cart.lines.map((line, i) => (
              <Stack key={line.id} gap="lg">
                {i > 0 && <Divider />}
                <CartLineRow line={line} rxGate={rxGate} />
              </Stack>
            ))}
          </Stack>
        </Card>

        {outOfStock && <Notice tone="danger">Some items are out of stock or above what we have. Lower the quantity or remove them to continue.</Notice>}
        {needsRx && <PrescriptionCard />}

        <CouponField />
        <TotalsCard totals={cart.totals} itemCount={cart.itemCount} />

        <Text variant="meta" tone="muted" align="center">
          Delivery and payment options are confirmed at checkout.
        </Text>
      </Stack>
    </Screen>
  );
}
