import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { makeStyles, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

const useWellStyles = makeStyles((t) => ({
  well: { width: 40, height: 40, borderRadius: t.radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.primarySoft },
  lg: { width: 52, height: 52, borderRadius: t.radius.lg },
  inverse: { backgroundColor: t.colors.inverseAlt },
}));

/** Rounded square holding an icon: list rows, cards, option rows. */
export function IconWell({ icon, size = 'md', inverse }: { icon: IconName; size?: 'md' | 'lg'; inverse?: boolean }) {
  const t = useTheme();
  const s = useWellStyles();
  return (
    <View style={[s.well, size === 'lg' && s.lg, inverse && s.inverse]}>
      <Icon name={icon} size={size === 'lg' ? t.size.icon : t.size.iconSm} tone={inverse ? 'primary' : 'accentText'} />
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** Replaces the default chevron (shown when pressable). */
  right?: ReactNode;
  onPress?: () => void;
  tone?: 'default' | 'danger';
}

const useStyles = makeStyles((t) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingVertical: t.space.md, minHeight: 56 },
  body: { flex: 1, gap: 2 },
}));

export function ListRow({ title, subtitle, icon, right, onPress, tone = 'default' }: ListRowProps) {
  const s = useStyles();
  const content = (
    <>
      {icon && <IconWell icon={icon} />}
      <View style={s.body}>
        <Text variant="bodyStrong" tone={tone === 'danger' ? 'danger' : 'default'}>
          {title}
        </Text>
        {subtitle && (
          <Text variant="meta" tone="muted" numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
      {right ?? (onPress ? <Icon name="chevronRight" size={18} tone="textMuted" /> : null)}
    </>
  );
  if (!onPress) return <View style={s.row}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      {content}
    </Pressable>
  );
}
