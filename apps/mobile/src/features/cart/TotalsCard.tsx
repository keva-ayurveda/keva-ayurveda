import { inr, type Totals } from '@store/storefront-kit';
import { Card, Divider, Row, Stack, Text } from '../../ui';

/** Server-computed totals. The app shows them; it never works them out. */
export function TotalsCard({ totals, itemCount, method }: { totals: Totals; itemCount: number; method?: 'prepaid' | 'cod' }) {
  const line = (label: string, value: string, tone: 'default' | 'accent' | 'muted' = 'default') => (
    <Row between key={label}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant="metaStrong" tone={tone}>
        {value}
      </Text>
    </Row>
  );
  return (
    <Card>
      <Stack gap="sm">
        {line(`Items (${itemCount})`, inr(totals.subtotalAmount))}
        {line('Delivery', totals.shippingAmount ? inr(totals.shippingAmount) : 'Free', totals.shippingAmount ? 'default' : 'accent')}
        {totals.appliedDiscounts.map((d) => line(d.code ? `Coupon ${d.code}` : d.title, `−${inr(d.amount)}`, 'accent'))}
        {totals.taxAmount > 0 && line(totals.config.taxInclusive === false ? 'GST' : 'Includes GST', inr(totals.taxAmount), 'muted')}
        {method === 'cod' && totals.codAmount > 0 && line('Pay online now (COD advance)', inr(totals.codAmount))}
        <Divider />
        <Row between>
          <Text variant="bodyStrong">Total</Text>
          <Text variant="price">{inr(totals.totalAmount)}</Text>
        </Row>
      </Stack>
    </Card>
  );
}
