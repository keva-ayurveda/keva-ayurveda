import { stockMessage, type CartLine } from '@store/storefront-kit';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';
import { mediaUrl } from '../../lib/api';
import { useCart } from '../../lib/cart-context';
import { makeStyles } from '../../theme';
import { Badge, Icon, Price, Row, Stack, Stepper, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  thumb: { width: 60, height: 60, borderRadius: t.radius.md, backgroundColor: t.colors.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
}));

export function CartLineRow({ line, rxGate }: { line: CartLine; rxGate: boolean }) {
  const s = useStyles();
  const { update, remove } = useCart();
  const img = mediaUrl(line.imagePath);

  const change = async (q: number) => {
    try {
      if (q <= 0) await remove(line.id);
      else await update(line.id, q);
    } catch (err) {
      Alert.alert('Couldn’t update the cart', stockMessage(err, line.productTitle) ?? 'Please try again.');
    }
  };

  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Pressable onPress={() => router.push({ pathname: '/product/[handle]', params: { handle: line.productHandle } })} style={s.thumb} accessibilityLabel={line.productTitle}>
        {img ? <Image source={{ uri: img }} style={{ width: '100%', height: '100%' }} /> : <Icon name="leaf" size={22} tone="accent" />}
      </Pressable>
      <Stack gap="xs" style={{ flex: 1 }}>
        <Text variant="productTitle" numberOfLines={2}>
          {line.productTitle}
        </Text>
        {line.variantTitle && line.variantTitle !== 'Default Title' && (
          <Text variant="meta" tone="muted">
            {line.variantTitle}
          </Text>
        )}
        <Row gap="sm">
          {line.rxRequired && rxGate && <Badge label="Rx" tone="rx" />}
          {!line.inStock && <Badge label="Out of stock" tone="danger" />}
        </Row>
        <Row between>
          <Price amount={line.lineTotal} compareAt={line.compareAtAmount ? line.compareAtAmount * line.quantity : null} size="sm" />
          <Stepper size="sm" value={line.quantity} min={0} max={Math.max(line.available, line.quantity)} onChange={(q) => void change(q)} />
        </Row>
      </Stack>
    </Row>
  );
}
