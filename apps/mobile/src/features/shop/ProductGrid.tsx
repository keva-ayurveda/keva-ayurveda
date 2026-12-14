import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { mediaUrl } from '../../lib/api';
import { useTheme } from '../../theme';
import { ProductCard } from '../../ui';
import { usePrescriptionGate } from './queries';
import { cardBadge, type ShopProduct } from './shop-data';
import { useQuickAdd } from './useQuickAdd';

function note(p: ShopProduct, rxGate: boolean): string | undefined {
  if (!p.inStock) return undefined;
  if (p.rxRequired && rxGate) return 'Rx needed';
  if (p.compareAtAmount && p.compareAtAmount > p.priceAmount) return `Save ₹${Math.round((p.compareAtAmount - p.priceAmount) / 100)}`;
  return 'In stock';
}

const open = (p: ShopProduct) => router.push({ pathname: '/product/[handle]', params: { handle: p.handle } });

/** Two-column grid of product cards (Store). Rendered inside the screen's scroll view. */
export function ProductGrid({ products }: { products: ShopProduct[] }) {
  const t = useTheme();
  const rxGate = usePrescriptionGate();
  const { quickAdd, adding } = useQuickAdd(rxGate);
  const rows: ShopProduct[][] = [];
  for (let i = 0; i < products.length; i += 2) rows.push(products.slice(i, i + 2));
  return (
    <View style={{ gap: t.space.md }}>
      {rows.map((row) => (
        <View key={row.map((p) => p.handle).join()} style={{ flexDirection: 'row', gap: t.space.md }}>
          {row.map((p) => (
            <ProductCard
              key={p.handle}
              title={p.title}
              imageUrl={mediaUrl(p.imagePath)}
              price={p.priceAmount}
              compareAt={p.compareAtAmount}
              badge={cardBadge(p)}
              note={note(p, rxGate)}
              onPress={() => open(p)}
              onAdd={p.inStock ? () => void quickAdd(p) : undefined}
              adding={adding === p.handle}
            />
          ))}
          {row.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ))}
    </View>
  );
}

/** Horizontal shelf of cards (Home). Bleeds to the screen edge. */
export function ProductShelf({ products }: { products: ShopProduct[] }) {
  const t = useTheme();
  const rxGate = usePrescriptionGate();
  const { quickAdd, adding } = useQuickAdd(rxGate);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -t.space.xl }} contentContainerStyle={{ paddingHorizontal: t.space.xl, gap: t.space.md }}>
      {products.map((p) => (
        <ProductCard
          key={p.handle}
          width={156}
          title={p.title}
          imageUrl={mediaUrl(p.imagePath)}
          price={p.priceAmount}
          compareAt={p.compareAtAmount}
          badge={cardBadge(p)}
          onPress={() => open(p)}
          onAdd={p.inStock ? () => void quickAdd(p) : undefined}
          adding={adding === p.handle}
        />
      ))}
    </ScrollView>
  );
}

