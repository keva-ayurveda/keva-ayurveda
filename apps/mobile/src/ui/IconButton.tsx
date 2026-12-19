import { Pressable, View } from 'react-native';
import { makeStyles, shadowStyle, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface IconButtonProps {
  icon: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  /** Card-coloured circle with a hairline and soft shadow (over images and busy grounds). */
  raised?: boolean;
  /** Dark filled circle (e.g. quick add). */
  filled?: boolean;
  size?: 'md' | 'sm';
  /** Count bubble, hidden at 0. */
  badge?: number;
}

const useStyles = makeStyles((t) => ({
  base: { width: 44, height: 44, borderRadius: t.radius.full, alignItems: 'center', justifyContent: 'center' },
  sm: { width: 32, height: 32 },
  raised: { backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border },
  filled: { backgroundColor: t.colors.inverse },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: t.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: t.colors.surface,
  },
}));

export function IconButton({ icon, onPress, accessibilityLabel, raised, filled, size = 'md', badge }: IconButtonProps) {
  const t = useTheme();
  const s = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${accessibilityLabel}, ${badge}` : accessibilityLabel}
      onPress={onPress}
      hitSlop={size === 'sm' ? 8 : 0}
      style={({ pressed }) => [
        s.base,
        size === 'sm' && s.sm,
        raised && s.raised,
        raised && shadowStyle(t, 'soft'),
        filled && s.filled,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Icon name={icon} size={size === 'sm' ? t.size.iconSm : t.size.icon} tone={filled ? 'textInverse' : 'text'} strokeWidth={filled ? 2.2 : 1.8} />
      {!!badge && badge > 0 && (
        <View style={s.badge}>
          <Text variant="count">
            {badge > 9 ? '9+' : badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
