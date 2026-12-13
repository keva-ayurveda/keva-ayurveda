import { Text as RNText, View, type TextProps as RNTextProps } from 'react-native';
import { makeStyles, textStyle, useTheme, type ColorRoles, type TypeRole } from '../theme';

export type TextTone = 'default' | 'muted' | 'accent' | 'inverse' | 'inverseMuted' | 'danger' | 'onPrimary' | 'success' | 'warning';

const TONE: Record<TextTone, keyof ColorRoles> = {
  default: 'text',
  muted: 'textMuted',
  accent: 'accentText',
  inverse: 'textInverse',
  inverseMuted: 'textInverseMuted',
  danger: 'danger',
  onPrimary: 'textOnPrimary',
  success: 'success',
  warning: 'warning',
};

export interface TextProps extends RNTextProps {
  variant?: TypeRole;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
  strike?: boolean;
}

export function Text({ variant = 'body', tone = 'default', align, strike, style, ...rest }: TextProps) {
  const t = useTheme();
  return (
    <RNText
      {...rest}
      style={[
        textStyle(t, variant),
        { color: t.colors[TONE[tone]] },
        align && { textAlign: align },
        strike && { textDecorationLine: 'line-through' },
        style,
      ]}
    />
  );
}

const useEyebrowStyles = makeStyles((t) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: t.space.sm },
  line: { width: 24, height: 1, backgroundColor: t.colors.accentText },
  lineInverse: { backgroundColor: t.colors.primary },
}));

/** Small uppercase label with a leading rule, as on the design's section intros. */
export function Eyebrow({ children, inverse }: { children: string; inverse?: boolean }) {
  const s = useEyebrowStyles();
  const t = useTheme();
  return (
    <View style={s.row}>
      <View style={[s.line, inverse && s.lineInverse]} />
      <Text variant="eyebrow" style={inverse ? { color: t.colors.primary } : undefined} tone={inverse ? 'inverse' : 'accent'}>
        {children}
      </Text>
    </View>
  );
}
