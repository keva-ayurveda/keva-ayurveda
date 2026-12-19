import { forwardRef, useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { makeStyles, textStyle, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface InputProps extends TextInputProps {
  label?: string;
  icon?: IconName;
  /** Node before the text (e.g. the +91 country pill). */
  prefix?: ReactNode;
  /** Node after the text (e.g. an Apply button). */
  suffix?: ReactNode;
  error?: string | null;
  hint?: string;
  size?: 'md' | 'lg';
}

const useStyles = makeStyles((t) => ({
  wrap: { gap: t.space.xs },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    height: t.size.control,
    paddingHorizontal: t.space.lg,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  lg: { height: 58, borderRadius: t.radius.full },
  focus: { borderColor: t.colors.accent, borderWidth: 1.5 },
  error: { borderColor: t.colors.danger },
  input: { flex: 1, height: '100%', color: t.colors.text },
}));

export const Input = forwardRef<TextInputInstance, InputProps>(function Input(
  { label, icon, prefix, suffix, error, hint, size = 'md', style, onFocus, onBlur, ...rest },
  ref,
) {
  const t = useTheme();
  const s = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.wrap}>
      {label && <Text variant="metaStrong">{label}</Text>}
      <View style={[s.field, size === 'lg' && s.lg, focused && s.focus, !!error && s.error]}>
        {icon && <Icon name={icon} size={t.size.iconSm} tone="textMuted" />}
        {prefix}
        <TextInput
          ref={ref}
          placeholderTextColor={t.colors.textMuted}
          selectionColor={t.colors.accent}
          accessibilityLabel={label ?? rest.placeholder}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[textStyle(t, size === 'lg' ? 'cardTitle' : 'body'), s.input, { lineHeight: undefined }, style]}
        />
        {suffix}
      </View>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
});
