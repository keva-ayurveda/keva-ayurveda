import { inr, type OrderSummary } from '@store/storefront-kit';
import { router } from 'expo-router';
import { Badge, Card, Icon, IconWell, Row, Stack, Text } from '../../ui';
import { statusLabel } from './status';

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function tone(label: string): 'success' | 'warning' | 'danger' | 'neutral' | 'soft' {
  if (label === 'Delivered') return 'success';
  if (label.startsWith('Payment')) return label === 'Payment failed' ? 'danger' : 'warning';
  if (label === 'Cancelled' || label === 'Returning to us') return 'danger';
  if (label === 'Refunded') return 'neutral';
  return 'soft';
}

export function OrderRow({ order }: { order: OrderSummary }) {
  const label = statusLabel(order);
  return (
    <Card padded="sm" onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })} accessibilityLabel={`Order ${order.orderNumber}, ${label}`}>
      <Row>
        <IconWell icon={label === 'Delivered' ? 'success' : 'package'} />
        <Stack gap="xxs" style={{ flex: 1 }}>
          <Row between>
            <Text variant="bodyStrong">#{order.orderNumber}</Text>
            <Text variant="priceSm">{inr(order.totalAmount)}</Text>
          </Row>
          <Row between>
            <Text variant="meta" tone="muted">
              {shortDate(order.placedAt ?? order.createdAt)}
            </Text>
            <Badge label={label.split(' · ')[0]!} tone={tone(label)} />
          </Row>
        </Stack>
        <Icon name="chevronRight" size={18} tone="textMuted" />
      </Row>
    </Card>
  );
}
