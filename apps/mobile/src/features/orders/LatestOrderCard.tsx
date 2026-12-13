import { inr } from '@store/storefront-kit';
import { router } from 'expo-router';
import { Card, IconWell, Row, Stack, Text, Icon } from '../../ui';
import { useOrders } from './queries';
import { statusLabel } from './status';

/** The newest order that is still on its way, on Home. Hidden when there is none. */
export function LatestOrderCard() {
  const { data } = useOrders();
  const live = data?.find((o) => o.status === 'open' && o.deliveryStatus !== 'delivered');
  if (!live) return null;
  return (
    <Card tone="soft" padded="sm" onPress={() => router.push({ pathname: '/order/[id]', params: { id: live.id } })} accessibilityLabel={`Order ${live.orderNumber}`}>
      <Row>
        <IconWell icon="truck" />
        <Stack gap="xxs" style={{ flex: 1 }}>
          <Text variant="eyebrow" tone="accent">
            Order {live.orderNumber}
          </Text>
          <Text variant="bodyStrong">{statusLabel({ ...live, createdAt: live.createdAt })}</Text>
          <Text variant="meta" tone="muted">
            {inr(live.totalAmount)} · tap to track
          </Text>
        </Stack>
        <Icon name="chevronRight" size={18} tone="textMuted" />
      </Row>
    </Card>
  );
}
