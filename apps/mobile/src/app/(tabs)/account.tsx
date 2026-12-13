import { useAuth } from '@store/storefront-kit/react';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { brand } from '../../brand';
import { formatPhone, profileOf } from '../../features/auth/profile';
import { useOrders } from '../../features/orders/queries';
import { usePrescriptions } from '../../features/shop/queries';
import { useCart } from '../../lib/cart-context';
import { call, email, openWhatsApp } from '../../lib/links';
import { makeStyles } from '../../theme';
import { Card, Divider, Header, Icon, ListRow, Row, Screen, SectionHeader, Stack, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  avatar: { width: 56, height: 56, borderRadius: t.radius.full, backgroundColor: t.colors.primary, alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: t.space.sm },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: t.colors.inverseAlt },
  rows: { paddingHorizontal: t.space.lg },
}));

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

export default function Account() {
  const s = useStyles();
  const { session, signOut } = useAuth();
  const me = profileOf(session?.user);
  const orders = useOrders();
  const rx = usePrescriptions();
  const { clear } = useCart();
  const rxOn = !!rx.data && rx.data.mode !== 'off';

  const active = (orders.data ?? []).filter((o) => o.status === 'open' && o.deliveryStatus !== 'delivered').length;
  const delivered = (orders.data ?? []).filter((o) => o.deliveryStatus === 'delivered').length;

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Your cart on this phone will be cleared.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await clear();
          await signOut();
        },
      },
    ]);

  const stat = (value: number | string, label: string) => (
    <View style={s.stat}>
      <Text variant="title" tone="inverse">
        {value}
      </Text>
      <Text variant="caption" tone="inverseMuted">
        {label}
      </Text>
    </View>
  );

  return (
    <Screen header={<Header title="Account" large />} tabBarSpace>
      <Stack gap="xl">
        <Card tone="inverse">
          <Stack gap="lg">
            <Row>
              <View style={s.avatar}>
                <Text variant="title">{initials(me.fullName)}</Text>
              </View>
              <Stack gap="xxs" style={{ flex: 1 }}>
                <Text variant="cardTitle" tone="inverse">
                  {me.fullName || 'Your account'}
                </Text>
                {!!me.phone && (
                  <Text variant="meta" tone="inverseMuted">
                    {formatPhone(me.phone)}
                  </Text>
                )}
                {!!me.email && (
                  <Text variant="meta" tone="inverseMuted" numberOfLines={1}>
                    {me.email}
                  </Text>
                )}
              </Stack>
            </Row>
            <Row gap="xs">
              {stat(orders.data?.length ?? '–', 'Orders')}
              <View style={s.statDivider} />
              {stat(orders.data ? active : '–', 'On the way')}
              <View style={s.statDivider} />
              {stat(orders.data ? delivered : '–', 'Delivered')}
            </Row>
          </Stack>
        </Card>

        <Card padded={false}>
          <View style={s.rows}>
            <ListRow icon="package" title="My orders" subtitle="Track, view details" onPress={() => router.push('/account/orders')} right={<Icon name="chevronRight" size={18} tone="textMuted" />} />
            {rxOn && (
              <>
                <Divider />
                <ListRow icon="document" title="Prescriptions" subtitle="Uploads and approvals" onPress={() => router.push('/account/prescriptions')} right={<Icon name="chevronRight" size={18} tone="textMuted" />} />
              </>
            )}
            <Divider />
            <ListRow icon="pin" title="Saved addresses" onPress={() => router.push('/account/addresses')} right={<Icon name="chevronRight" size={18} tone="textMuted" />} />
          </View>
        </Card>

        <Stack gap="md">
          <SectionHeader title="Help" />
          <Card padded={false}>
            <View style={s.rows}>
              <ListRow icon="chat" title="Order help on WhatsApp" subtitle={brand.hours} onPress={() => openWhatsApp(brand.whatsapp, 'Hi, I need help with an order.')} />
              <Divider />
              <ListRow icon="phone" title="Call for consultations" subtitle={formatPhone(brand.phone.consult)} onPress={() => call(brand.phone.consult)} />
              <Divider />
              <ListRow icon="mail" title="Email us" subtitle={brand.email} onPress={() => email(brand.email)} />
            </View>
          </Card>
        </Stack>

        <Card padded={false}>
          <View style={s.rows}>
            <ListRow icon="logout" title="Sign out" tone="danger" onPress={confirmSignOut} />
          </View>
        </Card>

        <Text variant="caption" tone="muted" align="center">
          {brand.name} · v{Constants.expoConfig?.version ?? '1.0.0'}
        </Text>
      </Stack>
    </Screen>
  );
}
