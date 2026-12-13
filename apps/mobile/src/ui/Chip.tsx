import { Pressable } from 'react-native';
import { makeStyles, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
  disabled?: boolean;
}

const useStyles = makeStyles((t) => ({
  base: {
    height: 38,
    paddingHorizontal: t.space.lg,
    borderRadius: t.radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.xs,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  active: { backgroundColor: t.colors.inverse, borderColor: t.colors.inverse },
  disabled: { opacity: 0.4 },
}));

export function Chip({ label, active, onPress, icon, disabled }: ChipProps) {
  const t = useTheme();
  const s = useStyles();
  const fg = active ? t.colors.textInverse : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.base, active && s.active, disabled && s.disabled, pressed && !active && { backgroundColor: t.colors.primarySoft }]}
    >
      {(icon || active) && <Icon name={icon ?? 'check'} size={14} color={fg} strokeWidth={2.2} />}
      <Text variant="metaStrong" style={{ color: fg }} strike={disabled}>
        {label}
      </Text>
    </Pressable>
  );
}
