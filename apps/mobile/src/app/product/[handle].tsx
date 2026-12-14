import { stockMessage } from '@store/storefront-kit';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartButton } from '../../features/shop/CartButton';
import { htmlToText } from '../../features/shop/html-text';
import { usePrescriptionGate, useProduct, useShop } from '../../features/shop/queries';
import { cardVariants } from '../../features/shop/shop-data';
import { mediaUrl } from '../../lib/api';
import { useCart } from '../../lib/cart-context';
import { makeStyles, useTheme } from '../../theme';
import { Badge, Button, Card, Chip, EmptyState, Header, Icon, IconButton, Loading, Notice, Price, Row, Screen, Stack, Stepper, Text } from '../../ui';

const useStyles = makeStyles((t) => ({
  gallery: { backgroundColor: t.colors.primarySoft, marginHorizontal: -t.space.xl, marginTop: -t.space.sm },
  slide: { alignItems: 'center', justifyContent: 'center' },
  overlay: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: t.space.lg },
  dots: { flexDirection: 'row', gap: 4, justifyContent: 'center', position: 'absolute', bottom: t.space.md, left: 0, right: 0 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.colors.borderStrong },
  dotOn: { width: 18, backgroundColor: t.colors.inverse },
  rx: { position: 'absolute', left: t.space.xl, bottom: t.space['2xl'] },
}));

/** Design 18: product. */
export default function ProductScreen() {
  const t = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { data: p, isLoading, isError, refetch } = useProduct(handle);
  const shop = useShop();
  const rxGate = usePrescriptionGate();
  const { add, busy } = useCart();
  const [qty, setQty] = useState(1);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [slide, setSlide] = useState(0);

  const stock = useMemo(() => {
    const card = shop.data?.products.find((x) => x.handle === handle);
    return new Map((card?.variants ?? []).map((v) => [v.id, v.inStock]));
  }, [shop.data, handle]);

  if (isLoading) return <Screen header={<Header onBack={router.back} />}><Loading /></Screen>;
  if (isError || !p)
    return (
      <Screen header={<Header onBack={router.back} />}>
        <EmptyState icon="search" title="Product not found" body="It may have been removed from the store." actionLabel="Try again" onAction={() => void refetch()} />
      </Screen>
    );

  const variants = cardVariants(
    p.variants.map((v) => ({ ...v, price_amount: v.priceAmount, compare_at_amount: v.compareAtAmount })),
    stock.size ? Object.fromEntries(stock) : null,
  );
  const selected = variants.find((v) => v.id === variantId) ?? variants.find((v) => v.inStock) ?? variants[0];
  const images = p.media.map((m) => mediaUrl(m.storagePath)).filter((u): u is string => !!u);
  const needsRx = p.rxRequired && rxGate;
  const soldOut = !selected?.inStock;
  const description = htmlToText(p.description);

  async function addToCart() {
    if (!selected) return;
    try {
      await add(selected.id, qty);
      Alert.alert('Added to cart', `${p!.title}${variants.length > 1 ? ` · ${selected.label}` : ''} × ${qty}`, [
        { text: 'Keep shopping', style: 'cancel' },
        { text: 'View cart', onPress: () => router.push('/cart') },
      ]);
    } catch (err) {
      Alert.alert('Couldn’t add to cart', stockMessage(err, selected.label) ?? 'Please try again in a moment.');
    }
  }

  return (
    <Screen
      edgeTop={false}
      glow={false}
      footer={
        <Row>
          <Stepper value={qty} onChange={setQty} disabled={soldOut} />
          <View style={{ flex: 1 }}>
            <Button
              label={soldOut ? 'Out of stock' : needsRx ? 'Add · prescription at checkout' : 'Add to cart'}
              block
              disabled={soldOut}
              loading={busy}
              onPress={addToCart}
            />
          </View>
        </Row>
      }
    >
      <View style={s.gallery}>
        {images.length ? (
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(u, i) => `${i}-${u}`}
            onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={[s.slide, { width, height: width }]}>
                <Image source={{ uri: item }} style={{ width, height: width }} contentFit="cover" transition={150} />
              </View>
            )}
          />
        ) : (
          <View style={[s.slide, { width, height: width * 0.8 }]}>
            <Icon name="leaf" size={64} tone="accent" strokeWidth={1.2} />
          </View>
        )}
        <View style={[s.overlay, { top: insets.top + t.space.xs }]}>
          <IconButton icon="back" raised onPress={router.back} accessibilityLabel="Back" />
          <CartButton />
        </View>
        {needsRx && (
          <View style={s.rx}>
            <Badge label="Rx · Prescription required" tone="rx" />
          </View>
        )}
        {images.length > 1 && (
          <View style={s.dots}>
            {images.map((u, i) => (
              <View key={`${i}-${u}`} style={[s.dot, i === slide && s.dotOn]} />
            ))}
          </View>
        )}
      </View>

      <Stack gap="xs">
        {p.productType && (
          <Text variant="eyebrow" tone="accent">
            {p.productType}
          </Text>
        )}
        <Text variant="headline">
          {p.title}
        </Text>
      </Stack>
      {selected && (
        <Stack gap="xxs">
          <Price amount={selected.priceAmount} compareAt={selected.compareAtAmount} size="lg" unit={variants.length > 1 ? selected.label : undefined} />
          <Text variant="metaStrong" tone="accent">
            Inclusive of all taxes
          </Text>
        </Stack>
      )}

      {variants.length > 1 && (
        <Stack gap="sm">
          <Text variant="metaStrong">{p.variants[0]?.option1 ? 'Size' : 'Option'}</Text>
          <Row gap="sm" style={{ flexWrap: 'wrap' }}>
            {variants.map((v) => (
              <Chip key={v.id} label={v.label} active={v.id === selected?.id} disabled={!v.inStock} onPress={() => setVariantId(v.id)} />
            ))}
          </Row>
        </Stack>
      )}

      {needsRx && (
        <Notice tone="info" title="Needs a prescription" icon="document">
          Add it to your cart now. At checkout, attach a valid prescription; our pharmacist checks it before the order is packed.
        </Notice>
      )}

      {!!description && (
        <Card>
          <Stack gap="sm">
            <Text variant="cardTitle">About</Text>
            <Text variant="body" tone="muted">
              {description}
            </Text>
          </Stack>
        </Card>
      )}
    </Screen>
  );
}
