import { inr } from '@store/storefront-kit';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { Text, type TextTone } from './Text';

export interface PriceProps {
  /** Paise. */
  amount: number;
  /** MRP in paise, struck through when higher than amount. */
  compareAt?: number | null;
  size?: 'sm' | 'md' | 'lg';
  tone?: TextTone;
  /** e.g. "200 ml" after the price. */
  unit?: string;
}

export function Price({ amount, compareAt, size = 'md', tone = 'default', unit }: PriceProps) {
  const t = useTheme();
  const showMrp = !!compareAt && compareAt > amount;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: t.space.xs, flexWrap: 'wrap' }}>
      <Text variant={size === 'lg' ? 'priceLg' : size === 'sm' ? 'priceSm' : 'price'} tone={tone}>
        {inr(amount)}
      </Text>
      {showMrp && (
        <Text variant="meta" tone="muted" strike style={{ fontFamily: t.fonts.body.regular }}>
          {inr(compareAt)}
        </Text>
      )}
      {unit && (
        <Text variant="meta" tone="muted">
          {unit}
        </Text>
      )}
    </View>
  );
}
