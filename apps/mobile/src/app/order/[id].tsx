import { inr } from '@store/storefront-kit';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Linking, View } from 'react-native';
import { brand } from '../../brand';
import { useOrder } from '../../features/orders/queries';
import { isConfirmed, orderSteps, statusLabel } from '../../features/orders/status';
import { makeStyles, useTheme } from '../../theme';
import { Button, Card, Divider, EmptyState, Header, Icon, IconWell, Loading, Notice, Row, Screen, Stack, Text, Timeline } from '../../ui';

const useStyles = makeStyles((t) => ({
  hero: { backgroundColor: t.colors.inverse, borderRadius: t.radius.card, padding: t.space['2xl'], alignItems: 'center', gap: t.space.sm },
  tick: { width: 64, height: 64, borderRadius: 32, backgroundColor: t.colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: t.space.xs },
  thumb: { width: 44, height: 44, borderRadius: t.radius.md, backgroundColor: t.colors.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
}));

/** Design 22: order placed + tracking. `placed=1` shows the celebration header after checkout. */
export default function OrderScreen() {
  const t = useTheme();
  const s = useStyles();
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>();
  const { data: order, isLoading, isError, refetch, isRefetching } = useOrder(id);
  const close = () => (placed ? router.dismissTo('/') : router.back());

  if (isLoading) return <Screen header={<Header onBack={close} title="Order" />}><Loading /></Screen>;
  if (isError || !order)
    return (
      <Screen header={<Header onBack={close} title="Order" />}>
        <EmptyState icon="warning" title="We couldn’t load this order" actionLabel="Try again" onAction={() => void refetch()} />
      </Screen>
    );

  const confirmed = isConfirmed(order);
  const f = order.fulfillments[0];
  const a = order.shippingAddress;

  return (
    <Screen
      header={<Header onBack={close} title={placed ? undefined : `Order ${order.orderNumber}`} />}
      onRefresh={() => void refetch()}
      refreshing={isRefetching}
      footer={
        placed ? (
          <Button label="Continue shopping" variant="dark" block onPress={() => router.dismissTo('/store')} />
        ) : f?.trackingUrl ? (
          <Button label="Track with courier" icon="truck" block onPress={() => void Linking.openURL(f.trackingUrl!)} />
        ) : undefined
      }
    >
      {placed && (
        <View style={s.hero}>
          <View style={s.tick}>
            <Icon name={confirmed ? 'check' : 'clock'} size={30} tone="textOnPrimary" strokeWidth={2.6} />
          </View>
          <Text variant="display" tone="inverse" align="center">
            {confirmed ? 'Order placed' : 'Confirming payment'}
          </Text>
          <Text variant="meta" tone="inverseMuted" align="center">
            {order.orderNumber} · {inr(order.totalAmount)}
            {order.paymentMethod === 'cod' ? ' · Cash on delivery' : confirmed ? ' · paid' : ''}
            {'\n'}Confirmation is sent on WhatsApp and email
          </Text>
        </View>
      )}

      {!confirmed && order.paymentMethod === 'prepaid' && (
        <Notice tone="warning" title="Waiting for the payment to confirm">
          This usually takes a few seconds. If money left your account, the order confirms automatically; nothing more to do.
        </Notice>
      )}

      {a?.line1 && (
        <Card padded="sm">
          <Row>
            <IconWell icon="truck" />
            <Stack gap="xxs" style={{ flex: 1 }}>
              <Text variant="bodyStrong">{statusLabel(order)}</Text>
              <Text variant="meta" tone="muted" numberOfLines={2}>
                To {a.name ? `${a.name} · ` : ''}
                {[a.line1, a.city, a.pincode].filter(Boolean).join(', ')}
              </Text>
            </Stack>
          </Row>
        </Card>
      )}

      <Card>
        <Timeline steps={orderSteps(order)} />
      </Card>

      <Card>
        <Stack gap="md">
          {order.items.map((it) => (
            <Row key={it.id}>
              <View style={s.thumb}>
                {it.imageUrl ? <Image source={{ uri: it.imageUrl }} style={{ width: '100%', height: '100%' }} /> : <Icon name="leaf" size={20} tone="accent" />}
              </View>
              <Stack gap="xxs" style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {it.productTitle} × {it.quantity}
                </Text>
                {it.variantTitle && (
                  <Text variant="meta" tone="muted">
                    {it.variantTitle}
                  </Text>
                )}
              </Stack>
              <Text variant="bodyStrong">{inr(it.totalAmount)}</Text>
            </Row>
          ))}
          <Divider />
          <Row between>
            <Text variant="meta" tone="muted">
              Delivery
            </Text>
            <Text variant="meta">{order.shippingAmount ? inr(order.shippingAmount) : 'Free'}</Text>
          </Row>
          {order.discountAmount > 0 && (
            <Row between>
              <Text variant="meta" tone="muted">
                Discount
              </Text>
              <Text variant="meta" tone="accent">
                −{inr(order.discountAmount)}
              </Text>
            </Row>
          )}
          <Row between>
            <Text variant="bodyStrong">Total</Text>
            <Text variant="price">{inr(order.totalAmount)}</Text>
          </Row>
        </Stack>
      </Card>

      <Button
        label="Help with this order"
        variant="ghost"
        icon="chat"
        iconPosition="left"
        block
        onPress={() => void Linking.openURL(`https://wa.me/${brand.whatsapp}?text=${encodeURIComponent(`Hi, I need help with order ${order.orderNumber}`)}`)}
      />
      <View style={{ height: t.space.sm }} />
    </Screen>
  );
}
