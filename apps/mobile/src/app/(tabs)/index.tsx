import { useAuth } from '@store/storefront-kit/react';
import { router } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { brand, specialities } from '../../brand';
import { profileOf } from '../../features/auth/profile';
import { LatestOrderCard } from '../../features/orders/LatestOrderCard';
import { CartButton } from '../../features/shop/CartButton';
import { ProductShelf } from '../../features/shop/ProductGrid';
import { useShop } from '../../features/shop/queries';
import { makeStyles, useTheme } from '../../theme';
import { Button, Card, Header, Icon, IconButton, IconWell, Row, Screen, SectionHeader, Stack, Text, type IconName } from '../../ui';

const useStyles = makeStyles((t) => ({
  quick: { alignItems: 'center', gap: t.space.xs, flex: 1 },
  quickIcon: { width: 52, height: 52, borderRadius: t.radius.lg, backgroundColor: t.colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm },
  tile: { width: '31%', flexGrow: 1, minHeight: 104, justifyContent: 'space-between', padding: t.space.sm, gap: t.space.sm },
}));

function Quick({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.quick, pressed && { opacity: 0.6 }]}>
      <View style={s.quickIcon}>
        <Icon name={icon} tone="accentText" />
      </View>
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Design 07a/07d: booking first, then specialities, then the store. */
export default function Home() {
  const t = useTheme();
  const s = useStyles();
  const { session } = useAuth();
  const shop = useShop();
  const first = profileOf(session?.user).fullName.split(' ')[0];
  const book = (topic?: string) => router.push({ pathname: '/care', params: topic ? { topic } : {} });

  return (
    <Screen
      tabBarSpace
      onRefresh={() => void shop.refetch()}
      refreshing={shop.isRefetching}
      header={
        <Header
          large
          title={first ? `Hello, ${first}` : 'Hello'}
          subtitle={brand.tagline}
          right={
            <Row gap="sm">
              <IconButton icon="chat" raised onPress={() => void Linking.openURL(`https://wa.me/${brand.whatsapp}`)} accessibilityLabel="WhatsApp us" />
              <CartButton />
            </Row>
          }
        />
      }
    >
      <Row gap="sm">
        <Quick icon="doctor" label="Consults" onPress={() => book()} />
        <Quick icon="medicine" label="Pharmacy" onPress={() => router.push('/store')} />
        <Quick icon="document" label="Prescription" onPress={() => router.push('/prescriptions/upload')} />
        <Quick icon="package" label="Orders" onPress={() => router.push('/account/orders')} />
        <Quick icon="phone" label="Call" onPress={() => void Linking.openURL(`tel:${brand.phone.consult}`)} />
      </Row>

      <Card tone="inverse">
        <Row between>
          <Stack gap="xxs" style={{ flex: 1 }}>
            <Text variant="cardTitle" tone="inverse">
              Book a consultation
            </Text>
            <Text variant="meta" style={{ color: t.colors.primary }}>
              At any Keva clinic · {brand.hours.split(' · ')[0]}
            </Text>
          </Stack>
          <Button label="Book now" size="sm" icon="arrowRight" onPress={() => book()} />
        </Row>
      </Card>

      <LatestOrderCard />

      <SectionHeader title="Specialities" actionLabel="View all" onAction={() => book()} />
      <View style={s.grid}>
        {specialities.map((sp) => (
          <Card key={sp.title} padded={false} style={s.tile} onPress={() => book(sp.title)} accessibilityLabel={`Book for ${sp.title}`}>
            <IconWell icon={sp.icon as IconName} />
            <Text variant="metaStrong">{sp.title}</Text>
          </Card>
        ))}
      </View>

      {!!shop.data?.products.length && (
        <>
          <SectionHeader title="From the Keva pharmacy" actionLabel="Shop all" onAction={() => router.push('/store')} />
          <ProductShelf products={shop.data.products.slice(0, 10)} />
        </>
      )}
    </Screen>
  );
}
