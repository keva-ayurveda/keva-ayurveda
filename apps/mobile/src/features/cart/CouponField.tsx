import { useState } from 'react';
import { Pressable } from 'react-native';
import { useCart } from '../../lib/cart-context';
import { Card, Icon, IconWell, Input, Row, Stack, Text } from '../../ui';

export function CouponField() {
  const { cart, applyCode } = useCart();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const applied = cart?.discountCode;

  async function apply(next: string | null) {
    setBusy(true);
    setError(null);
    try {
      const res = await applyCode(next);
      if (next && res?.discountError) setError(res.discountError);
      else setCode('');
    } catch {
      setError('We couldn’t apply that code. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (applied && !cart?.discountError) {
    return (
      <Card tone="soft" padded="sm">
        <Row>
          <IconWell icon="offer" />
          <Stack gap="xxs" style={{ flex: 1 }}>
            <Text variant="bodyStrong">{applied}</Text>
            <Text variant="meta" tone="muted">
              Coupon applied
            </Text>
          </Stack>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove coupon" onPress={() => void apply(null)} hitSlop={10} disabled={busy}>
            <Icon name="close" size={18} tone="textMuted" />
          </Pressable>
        </Row>
      </Card>
    );
  }

  return (
    <Input
      icon="tag"
      placeholder="Coupon code"
      value={code}
      onChangeText={(v) => setCode(v.toUpperCase())}
      autoCapitalize="characters"
      autoCorrect={false}
      returnKeyType="done"
      onSubmitEditing={() => code.trim() && void apply(code.trim())}
      error={error}
      suffix={
        <Pressable accessibilityRole="button" onPress={() => code.trim() && void apply(code.trim())} disabled={busy || !code.trim()} hitSlop={8}>
          <Text variant="metaStrong" tone={code.trim() ? 'accent' : 'muted'}>
            {busy ? 'Applying…' : 'Apply'}
          </Text>
        </Pressable>
      }
    />
  );
}
