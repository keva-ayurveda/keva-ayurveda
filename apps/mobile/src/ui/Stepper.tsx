import { Pressable, View } from 'react-native';
import { makeStyles } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  size?: 'md' | 'sm';
}

const useStyles = makeStyles((t) => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: t.radius.full,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
    height: t.size.control,
  },
  sm: { height: 36 },
  btn: { width: 40, height: '100%', alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 22, textAlign: 'center' },
}));

export function Stepper({ value, onChange, min = 1, max = 99, disabled, size = 'md' }: StepperProps) {
  const s = useStyles();
  const btn = (dir: -1 | 1) => {
    const next = value + dir;
    const blocked = disabled || next < min || next > max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? 'Decrease quantity' : 'Increase quantity'}
        disabled={blocked}
        onPress={() => onChange(next)}
        style={({ pressed }) => [s.btn, (blocked || pressed) && { opacity: 0.4 }]}
      >
        <Icon name={dir < 0 ? 'minus' : 'plus'} size={16} strokeWidth={2.2} />
      </Pressable>
    );
  };
  return (
    <View style={[s.wrap, size === 'sm' && s.sm]} accessibilityLabel={`Quantity ${value}`}>
      {btn(-1)}
      <Text variant="bodyStrong" style={s.value}>
        {value}
      </Text>
      {btn(1)}
    </View>
  );
}
