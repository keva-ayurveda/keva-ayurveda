import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Pressable, View, type ViewStyle } from 'react-native';
import { makeStyles, shadowStyle, useTheme, type ColorRoles } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'soft';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  block?: boolean;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  accessibilityLabel?: string;
  style?: ViewStyle;
}

const PALETTE: Record<ButtonVariant, { bg: keyof ColorRoles | null; fg: keyof ColorRoles; pressed: keyof ColorRoles | null; border?: keyof ColorRoles }> = {
  primary: { bg: 'primary', fg: 'textOnPrimary', pressed: 'primaryPressed' },
  dark: { bg: 'inverse', fg: 'textInverse', pressed: 'inverseAlt' },
  outline: { bg: null, fg: 'text', pressed: 'muted', border: 'borderStrong' },
  ghost: { bg: 'surface', fg: 'text', pressed: 'muted', border: 'border' },
  soft: { bg: 'primarySoft', fg: 'text', pressed: 'primary' },
};

const useStyles = makeStyles((t) => ({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: t.space.sm,
    borderRadius: t.radius.full,
    paddingHorizontal: t.space['3xl'],
  },
  md: { height: t.size.control },
  sm: { height: t.size.controlSm, paddingHorizontal: t.space.lg },
  block: { alignSelf: 'stretch' },
  disabled: { opacity: 0.5 },
}));

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  block,
  loading,
  disabled,
  icon,
  iconPosition = 'right',
  accessibilityLabel,
  style,
}: ButtonProps) {
  const t = useTheme();
  const s = useStyles();
  const p = PALETTE[variant];
  const fg = t.colors[p.fg];
  const inactive = disabled || loading;
  const iconEl = icon ? <Icon name={icon} size={t.size.iconSm} color={fg} strokeWidth={2} /> : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        onPress?.();
      }}
      style={({ pressed }) => [
        s.base,
        size === 'sm' ? s.sm : s.md,
        block && s.block,
        {
          backgroundColor: pressed && p.pressed ? t.colors[p.pressed] : p.bg ? t.colors[p.bg] : 'transparent',
          borderWidth: p.border ? 1.5 : 0,
          borderColor: p.border ? t.colors[p.border] : undefined,
        },
        variant === 'primary' && !inactive && shadowStyle(t, 'cta'),
        inactive && s.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          {iconPosition === 'left' && iconEl}
          <Text variant={size === 'sm' ? 'labelSm' : 'label'} style={{ color: fg }} numberOfLines={1}>
            {label}
          </Text>
          {iconPosition === 'right' && iconEl}
        </View>
      )}
    </Pressable>
  );
}
