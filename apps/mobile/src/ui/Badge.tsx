import { View } from 'react-native';
import { makeStyles, useTheme, type ColorRoles } from '../theme';
import { Text } from './Text';

export type BadgeTone = 'sale' | 'rx' | 'neutral' | 'soft' | 'success' | 'warning' | 'danger';

const TONES: Record<BadgeTone, { bg: keyof ColorRoles; fg: keyof ColorRoles }> = {
  sale: { bg: 'accentText', fg: 'white' },
  rx: { bg: 'inverse', fg: 'textInverse' },
  neutral: { bg: 'muted', fg: 'text' },
  soft: { bg: 'primarySoft', fg: 'accentText' },
  success: { bg: 'successSoft', fg: 'success' },
  warning: { bg: 'warningSoft', fg: 'warning' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
};

const useStyles = makeStyles((t) => ({
  base: { alignSelf: 'flex-start', paddingHorizontal: t.space.sm, paddingVertical: 2, borderRadius: t.radius.full },
}));

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const t = useTheme();
  const s = useStyles();
  const c = TONES[tone];
  return (
    <View style={[s.base, { backgroundColor: t.colors[c.bg] }]}>
      <Text variant="badge" style={{ color: t.colors[c.fg] }}>
        {label}
      </Text>
    </View>
  );
}
