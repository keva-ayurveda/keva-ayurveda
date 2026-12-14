import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { makeStyles, shadowStyle, useTheme } from '../theme';

export type CardTone = 'surface' | 'soft' | 'inverse' | 'outline';

export interface CardProps {
  children: ReactNode;
  tone?: CardTone;
  padded?: boolean | 'sm';
  /** Selected state: stronger border on the soft tint (radio cards). */
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: ViewStyle | ViewStyle[];
  elevated?: boolean;
}

const useStyles = makeStyles((t) => ({
  base: { borderRadius: t.radius.xl, overflow: 'hidden' },
  surface: { backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border },
  soft: { backgroundColor: t.colors.primarySoft },
  inverse: { backgroundColor: t.colors.inverse },
  outline: { borderWidth: 1, borderColor: t.colors.border },
  selected: { backgroundColor: t.colors.primarySoft, borderWidth: 1.5, borderColor: t.colors.accent },
  padded: { padding: t.space.lg },
  paddedSm: { padding: t.space.md },
}));

export function Card({ children, tone = 'surface', padded = true, selected, onPress, accessibilityLabel, style, elevated }: CardProps) {
  const t = useTheme();
  const s = useStyles();
  const styles = [
    s.base,
    s[tone],
    selected && s.selected,
    padded === true && s.padded,
    padded === 'sm' && s.paddedSm,
    elevated && shadowStyle(t, 'soft'),
    style,
  ];
  if (!onPress) return <View style={styles}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected !== undefined ? { selected } : undefined}
      onPress={onPress}
      style={({ pressed }) => [...styles, pressed && { opacity: 0.85 }]}
    >
      {children}
    </Pressable>
  );
}
