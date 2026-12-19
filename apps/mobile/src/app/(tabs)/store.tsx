import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { CartButton } from '../../features/shop/CartButton';
import { ProductGrid } from '../../features/shop/ProductGrid';
import { usePrescriptionGate, useSearch, useShop } from '../../features/shop/queries';
import { filterCollections, productsIn } from '../../features/shop/shop-data';
import { useTheme } from '../../theme';
import { Card, Chip, EmptyState, Header, IconButton, IconWell, Input, Loading, Row, Screen, Stack, Text } from '../../ui';

/** Design 17: search, category chips, product grid. */
export default function StoreScreen() {
  const t = useTheme();
  const shop = useShop();
  const rxGate = usePrescriptionGate();
  const [query, setQuery] = useState('');
  const [collection, setCollection] = useState<string | null>(null);
  const search = useSearch(query);

  const chips = useMemo(() => (shop.data ? filterCollections(shop.data) : []), [shop.data]);
  const products = search.results ?? (shop.data ? productsIn(shop.data, collection) : []);
  const heading = search.results ? `Results for “${query.trim()}”` : collection ? chips.find((c) => c.handle === collection)?.title ?? 'Products' : 'All products';

  return (
    <Screen
      tabBarSpace
      onRefresh={() => void shop.refetch()}
      refreshing={shop.isRefetching}
      header={
        <Header
          large
          title="Store"
          right={
            <Row gap="sm">
              {rxGate && <IconButton icon="document" raised onPress={() => router.push('/prescriptions/upload')} accessibilityLabel="Upload prescription" />}
              <CartButton />
            </Row>
          }
        />
      }
    >
      <Input icon="search" value={query} onChangeText={setQuery} placeholder="Search medicines, oils, churnas…" returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false} />
      {!search.results && chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -t.space.xl }} contentContainerStyle={{ paddingHorizontal: t.space.xl, gap: t.space.sm }}>
          <Chip label="All" active={collection === null} onPress={() => setCollection(null)} />
          {chips.map((c) => (
            <Chip key={c.handle} label={c.title} active={collection === c.handle} onPress={() => setCollection(c.handle)} />
          ))}
        </ScrollView>
      )}
      {rxGate && !search.results && (
        <Card tone="soft" padded="sm" onPress={() => router.push('/prescriptions/upload')} accessibilityLabel="Upload a prescription">
          <Row>
            <IconWell icon="document" />
            <Stack gap="xxs" style={{ flex: 1 }}>
              <Text variant="bodyStrong">Have a prescription?</Text>
              <Text variant="meta" tone="muted">
                Upload it once and use it at checkout
              </Text>
            </Stack>
          </Row>
        </Card>
      )}
      {shop.isLoading ? (
        <Loading label="Loading the store" />
      ) : shop.isError ? (
        <EmptyState icon="warning" title="We couldn’t load the store" body="Check your connection and try again." actionLabel="Try again" onAction={() => void shop.refetch()} />
      ) : products.length === 0 ? (
        <EmptyState icon="search" title={search.results ? 'No matches' : 'Nothing here yet'} body={search.results ? 'Try another name, like “ashwagandha” or “oil”.' : undefined} />
      ) : (
        <Stack gap="md">
          <Row between>
            <Text variant="section">{heading}</Text>
            <Text variant="meta" tone="muted">
              {products.length} items
            </Text>
          </Row>
          <ProductGrid products={products} />
        </Stack>
      )}
    </Screen>
  );
}
