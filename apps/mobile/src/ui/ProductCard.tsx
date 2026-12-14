import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import { makeStyles } from '../theme';
import { Badge, type BadgeTone } from './Badge';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Price } from './Price';
import { Text } from './Text';

export interface ProductCardProps {
  title: string;
  imageUrl: string | null;
  /** Paise. */
  price: number;
  compareAt?: number | null;
  badge?: { label: string; tone: BadgeTone } | null;
  /** Short line under the price ("In stock", "Rx needed"). */
  note?: string;
  onPress: () => void;
  onAdd?: () => void;
  adding?: boolean;
  width?: number;
}

const useStyles = makeStyles((t) => ({
  card: { backgroundColor: t.colors.surface, borderRadius: t.radius.xl, padding: t.space.sm, borderWidth: 1, borderColor: t.colors.border, gap: t.space.sm },
  well: { aspectRatio: 1, borderRadius: t.radius.lg, backgroundColor: t.colors.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  img: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: t.space.sm, left: t.space.sm },
  body: { paddingHorizontal: t.space.xxs, gap: 2, paddingBottom: t.space.xxs },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: t.space.xs },
}));

export function ProductCard({ title, imageUrl, price, compareAt, badge, note, onPress, onAdd, adding, width }: ProductCardProps) {
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [s.card, width ? { width } : { flex: 1 }, pressed && { opacity: 0.85 }]}>
      <View style={s.well}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={s.img} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="leaf" size={36} tone="accent" strokeWidth={1.4} />
        )}
        {badge && (
          <View style={s.badge}>
            <Badge label={badge.label} tone={badge.tone} />
          </View>
        )}
      </View>
      <View style={s.body}>
        <Text variant="productTitle" numberOfLines={2} style={{ minHeight: 2 * 19.5 }}>
          {title}
        </Text>
        <View style={s.priceRow}>
          <View style={{ flex: 1 }}>
            <Price amount={price} compareAt={compareAt} size="sm" />
            {note && (
              <Text variant="caption" tone="accent" numberOfLines={1}>
                {note}
              </Text>
            )}
          </View>
          {onAdd && (
            <View style={{ opacity: adding ? 0.5 : 1 }}>
              <IconButton icon="plus" filled size="sm" onPress={adding ? undefined : onAdd} accessibilityLabel={`Add ${title} to cart`} />
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}
